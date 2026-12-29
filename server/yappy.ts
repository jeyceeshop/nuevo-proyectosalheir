import { createHmac, randomBytes } from "node:crypto";
import { z } from "zod";
import { Invalid, type Rpc } from "./db.js";
import { authorize, limit } from "./auth.js";

// API de movimientos de Yappy Comercial, independiente del producto Botón de Pago.
const unavailable = () =>
  new Invalid("Yappy Comercial no está disponible. Inténtalo más tarde.", 503);
const referenceId = z.string().regex(/^[a-zA-Z0-9_-]{1,128}$/);
const day = (date: Date) =>
  new Intl.DateTimeFormat("sv-SE", {
    timeZone: "America/Panama",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
const headerName = (s: string) =>
  /^[A-Za-z][A-Za-z0-9-]{0,63}$/.test(s) &&
  !/^(authorization|content-type|content-length|host|cookie|connection|transfer-encoding)$/i.test(
    s,
  );
function config() {
  const {
    YAPPY_API_URL: base,
    YAPPY_API_KEY: key,
    YAPPY_SECRET_KEY: secret,
    YAPPY_ALIAS: alias,
    YAPPY_API_KEY_HEADER: header,
    YAPPY_SECRET_KEY_HEADER: secretHeader,
  } = process.env;
  if (
    !base ||
    !key ||
    !secret ||
    !alias ||
    !header ||
    !headerName(header) ||
    (secretHeader &&
      (!headerName(secretHeader) ||
        header.toLowerCase() === secretHeader.toLowerCase())) ||
    !/^[a-zA-Z0-9._-]{1,64}$/.test(alias)
  )
    throw unavailable();
  const url = URL.parse(base);
  if (
    !url ||
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.port ||
    url.search ||
    url.hash ||
    !/(^|\.)(yappy\.com\.pa|yappy\.cloud|yappycloud\.com)$/.test(url.hostname)
  )
    throw unavailable();
  return {
    base: url.href.replace(/\/$/, ""),
    key,
    secret,
    alias,
    header,
    secretHeader,
  };
}
type Config = ReturnType<typeof config>;
type Request = (path: string, body?: unknown) => Promise<unknown>;
const envelope = z.object({
  status: z.object({ code: z.string() }),
  body: z.unknown().optional(),
});
async function session<T>(cfg: Config, work: (request: Request) => Promise<T>) {
  let token = "";
  const signal = AbortSignal.timeout(14500);
  const request: Request = async (path, body) => {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      [cfg.header]: cfg.key,
    };
    if (cfg.secretHeader) headers[cfg.secretHeader] = cfg.secret;
    if (token) headers.Authorization = "Bearer " + token;
    const response = await fetch(cfg.base + "/v1/" + path, {
      method: body ? "POST" : "GET",
      headers,
      signal,
      cache: "no-store",
      redirect: "error",
      body: body ? JSON.stringify({ body }) : undefined,
    });
    if (!response.ok) throw unavailable();
    const result = envelope.parse(await response.json());
    if (result.status.code === "YP-0001" && path === "movement/history")
      return { transactions: [] };
    if (result.status.code !== "YP-0000") throw unavailable();
    return result.body;
  };
  try {
    const code = createHmac("sha256", cfg.secret)
      .update(cfg.key + day(new Date()))
      .digest("hex");
    const value = z.string().min(1);
    const login = z
      .object({
        state: z.literal("OPEN"),
        token: z.union([value, z.object({ token: value })]),
      })
      .parse(await request("session/login", { code }));
    token = typeof login.token === "string" ? login.token : login.token.token;
    return await work(request);
  } catch (err) {
    if (err instanceof Invalid) throw err;
    throw unavailable();
  } finally {
    if (token) await request("session/logout").catch(() => undefined);
  }
}

export async function checkDirectory(rpc: Rpc) {
  const cfg = config();
  if ((await rpc("yappy_ready", {})) !== true) throw unavailable();
  await session(cfg, async (request) => {
    const data = z
      .object({
        collections: z.array(z.object({ type: z.string(), alias: z.string() })),
      })
      .parse(await request("collection-method"));
    if (
      !data.collections.some(
        (m) => m.type === "DIRECTORIO" && m.alias === cfg.alias,
      )
    )
      throw unavailable();
  });
  return { alias: cfg.alias };
}

export async function prepareYappy(rpc: Rpc) {
  if (process.env.YAPPY_ENABLED !== "true") throw unavailable();
  const { alias } = await checkDirectory(rpc);
  return {
    alias,
    reference: "ALH" + randomBytes(6).toString("hex").toUpperCase(),
  };
}
type Pending = {
  paid: false;
  staff: boolean;
  reference: string;
  alias: string;
  amount: number;
  created: string;
};
const movement = z.object({
  id: referenceId,
  status: z.string(),
  role: z.string(),
  payment_date: z.iso.datetime({ offset: true }),
  creditor: z.object({ alias: z.string() }),
  charge: z.object({ amount: z.number().positive(), currency: z.string() }),
  description: z.string().nullish(),
  bill_description: z.string().nullish(),
});
const history = z.object({
  transactions: z.array(z.unknown()),
  pagination: z
    .object({
      has_next_page: z.boolean().optional(),
      token: z.string().optional(),
    })
    .optional(),
});
function matching(value: unknown, order: Pending) {
  const { data: x } = movement.safeParse(value);
  if (
    !x ||
    x.status !== "COMPLETED" ||
    x.role !== "CREDIT" ||
    x.charge.currency !== "USD" ||
    x.creditor.alias !== order.alias ||
    x.charge.amount !== order.amount ||
    Date.parse(x.payment_date) < Date.parse(order.created) ||
    ![x.description, x.bill_description].some(
      (v) => v?.trim().toUpperCase() === order.reference,
    )
  )
    return;
  return {
    id: x.id,
    amount: x.charge.amount,
    currency: x.charge.currency,
    alias: x.creditor.alias,
    role: x.role,
    status: x.status,
    reference: order.reference,
    paidAt: x.payment_date,
  };
}

async function findCredit(
  request: Request,
  order: Pending,
  transaction?: string,
) {
  if (transaction) {
    const credit = matching(await request("movement/" + transaction), order);
    return credit?.id === transaction ? credit : undefined;
  }
  const now = new Date();
  const pagination = {
    start_date: day(
      new Date(
        Math.max(Date.parse(order.created), now.getTime() - 6 * 86400000),
      ),
    ),
    end_date: day(now),
    limit: 10,
  };
  let token: string | undefined;
  for (let page = 0; page < 3; page++) {
    const data = history.parse(
      await request("movement/history", {
        pagination: {
          ...pagination,
          ...(token ? { has_next_page: true, token } : {}),
        },
        filter: [
          { id: "ROLE", value: "CREDIT" },
          { id: "COLLECTION_ALIAS", value: order.alias },
        ],
      }),
    );
    for (const item of data.transactions) {
      const candidate = matching(item, order);
      if (!candidate) continue;
      const detail = matching(await request("movement/" + candidate.id), order);
      if (detail?.id === candidate.id) return detail;
    }
    token = data.pagination?.token;
    if (!data.pagination?.has_next_page || !token) break;
  }
}
export async function verifyYappy(
  rpc: Rpc,
  sessionHash: string,
  input: Record<string, unknown>,
  ip: string,
) {
  if (!sessionHash) throw new Invalid("Vuelve a abrir el pedido.", 403);
  const id = z
    .string()
    .regex(/^PA-[A-F0-9]{20}$/)
    .parse(input.id);
  const transaction = referenceId.optional().parse(input.transaction);
  if (transaction) await authorize(rpc, sessionHash, "payments");
  const args = { session: sessionHash, id };
  const order = await rpc<Pending | { paid: true }>("yappy_order", args);
  if (order.paid) return { paid: true };
  if (order.staff && !transaction)
    await authorize(rpc, sessionHash, "payments");
  const cfg = config();
  if (order.alias !== cfg.alias) throw unavailable();
  await limit(rpc, "yappy:" + ip, 40);
  await limit(rpc, "yappy:ticket:" + id, 8);
  const credit = await session(cfg, (r) => findCredit(r, order, transaction));
  if (!credit) return { paid: false };
  return rpc("yappy_settle", { ...args, credit });
}
