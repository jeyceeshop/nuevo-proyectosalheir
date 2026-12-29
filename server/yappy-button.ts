import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import { z } from "zod";
import type { Totals, YappyEnvironment } from "../src/types/index.js";
import { Invalid, type Rpc } from "./db.js";
import { authorize, limit } from "./auth.js";

const unavailable = () =>
  new Invalid(
    "El botón de Yappy no está disponible. Revisa el estado del pedido antes de volver a intentarlo.",
    503,
  );
const hosts = {
  sandbox: "https://api-comecom-uat.yappycloud.com",
  production: "https://apipagosbg.bgeneral.cloud",
};
export function buttonEnvironment(): YappyEnvironment | null {
  const env = process.env.YAPPY_BUTTON_ENV;
  return env === "sandbox" || env === "production" ? env : null;
}
function config(privatePayment = false) {
  const environment =
    privatePayment && process.env.YAPPY_BUTTON_ENV === "centavo"
      ? "production"
      : buttonEnvironment();
  const {
    YAPPY_MERCHANT_ID: merchantId,
    YAPPY_BUTTON_SECRET: secret,
    YAPPY_TEST_PHONE: phone,
    PUBLIC_SITE_URL: site,
    VERCEL_ENV: deploy,
  } = process.env;
  if (
    !environment ||
    !site ||
    (environment === "sandbox" && !/^6[0-9]{7}$/.test(phone || "")) ||
    !merchantId?.trim() ||
    !secret ||
    !/^[A-Za-z0-9+/]+={0,2}$/.test(secret) ||
    (deploy && (deploy === "production") !== (environment === "production"))
  )
    throw unavailable();
  const domain = new URL(site).origin;
  const key = Buffer.from(secret, "base64").toString("utf8").split(".")[0];
  if (
    !domain.startsWith("https://") ||
    (site !== domain && site !== domain + "/") ||
    !key.trim() ||
    key.includes("\uFFFD")
  )
    throw unavailable();
  return {
    environment,
    domain,
    merchantId,
    key,
    host: hosts[environment],
    phone: environment === "sandbox" ? phone : undefined,
  };
}
type Config = ReturnType<typeof config>;
const identifier = () =>
  Array.from(
    { length: 15 },
    () => "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ"[randomInt(36)],
  ).join("");
async function ready(rpc: Rpc) {
  const cfg = config();
  if ((await rpc("button_ready", {})) !== true) throw unavailable();
  return cfg;
}
export async function prepareButton(rpc: Rpc) {
  const { environment } = await ready(rpc);
  return { mode: "button" as const, environment, reference: identifier() };
}
async function post(
  cfg: Config,
  path: string,
  data: Record<string, unknown>,
  authorization?: string,
) {
  try {
    const response = await fetch(cfg.host + "/payments/" + path, {
      method: "POST",
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(6500),
      headers: {
        "Content-Type": "application/json",
        ...(authorization && { Authorization: authorization }),
      },
      body: JSON.stringify(data),
    });
    if (!response.ok) throw unavailable();
    const result = await response.json();
    if (!result?.body || /^E\d+$/i.test(String(result.status?.code)))
      throw unavailable();
    return result.body as unknown;
  } catch {
    throw unavailable();
  }
}
const token = z.string().trim().min(1);
async function validate(cfg: Config) {
  const response = await post(cfg, "validate/merchant", {
    merchantId: cfg.merchantId,
    urlDomain: cfg.domain,
  });
  const parsed = z
    .object({ token, epochTime: z.coerce.number().int().positive().optional() })
    .safeParse(response);
  if (!parsed.success) throw unavailable();
  return parsed.data;
}
export async function checkButton(rpc: Rpc) {
  const cfg = await ready(rpc);
  await validate(cfg);
  return { environment: cfg.environment };
}
export function amounts(t: Totals) {
  const cents = [t.subtotal, t.shipping, t.discount, t.tax, t.total].map((n) =>
    Math.round(n * 100),
  );
  const [items, shipping, discount, tax, total] = cents;
  if (
    cents.some((n) => !Number.isSafeInteger(n) || n < 0) ||
    total <= 0 ||
    items + shipping - discount + tax !== total
  )
    throw unavailable();
  const money = (n: number) => (n / 100).toFixed(2);
  return {
    subtotal: money(items + shipping),
    discount: money(discount),
    taxes: money(tax),
    total: money(total),
  };
}
async function createPayment(
  cfg: Config,
  orderId: string,
  prices: ReturnType<typeof amounts>,
) {
  const merchant = await validate(cfg);
  const response = await post(
    cfg,
    "payment-wc",
    {
      merchantId: cfg.merchantId,
      domain: cfg.domain,
      orderId,
      paymentDate: merchant.epochTime ?? Math.floor(Date.now() / 1000),
      ipnUrl: cfg.domain + "/api/yappy-ipn",
      ...(cfg.phone && { aliasYappy: cfg.phone }),
      ...prices,
    },
    merchant.token,
  );
  const payment = z
    .object({ transactionId: token.max(128), documentName: token, token })
    .safeParse(response);
  if (!payment.success || payment.data.token === merchant.token)
    throw unavailable();
  return payment.data;
}

// La sesión de pago solo permite esta operación. No se acepta un importe del navegador.
export async function centAction(
  rpc: Rpc,
  session: string,
  action: string,
  next?: string,
) {
  if (
    !session ||
    process.env.PORTAL_ENABLED !== "true" ||
    process.env.YAPPY_BUTTON_ENV !== "centavo"
  )
    throw new Invalid("Acceso privado no disponible.", 403);
  if (action === "centOwner" || action === "centOpen") {
    const staff = await authorize(rpc, session, "settings");
    if (!staff.owner)
      throw new Invalid("Solo el propietario puede abrir este cobro.", 403);
    if (action === "centOwner") return rpc("cent_owner", { session });
    config(true);
    await limit(rpc, "cent:open:" + staff.id, 5);
    return rpc("cent_open", {
      session,
      next,
      orderId: identifier().slice(0, 14),
    });
  }
  if (action === "centStatus") {
    await limit(rpc, "cent:status:" + session, 240);
    return rpc("cent_status", { session });
  }
  if (action !== "centStart") throw new Invalid("Acceso restringido.", 403);
  const cfg = config(true);
  const { orderId } = await rpc<{ orderId: string }>("cent_begin", { session });
  try {
    const payment = await createPayment(cfg, orderId, {
      total: "0.01",
      subtotal: "0.01",
      taxes: "0.00",
      discount: "0.00",
    });
    if (
      (await rpc("cent_attach", {
        session,
        orderId,
        transactionId: payment.transactionId,
      })) !== true
    )
      throw unavailable();
    return payment;
  } catch (error) {
    await rpc("cent_abort", { session, orderId }).catch(() => {});
    throw error;
  }
}
export async function buttonAction(
  rpc: Rpc,
  session: string,
  input: Record<string, unknown>,
  ip: string,
) {
  if (!session) throw new Invalid("Vuelve a abrir el pedido.", 403);
  const id = z
    .string()
    .regex(/^PA-[A-F0-9]{20}$/)
    .parse(input.id);
  const cfg = config();
  const args = { session, id, environment: cfg.environment };
  if (input.action === "yappyStatus") {
    await limit(rpc, "button:status:" + session, 240);
    return rpc("button_status", args);
  }
  await limit(rpc, "button:start:" + ip, 30);
  const orderId = identifier();
  const attempt = { orderId, environment: cfg.environment };
  const totals = await rpc<Totals>("button_begin", { ...args, orderId });
  try {
    const prices = amounts(totals);
    const payment = await createPayment(cfg, orderId, prices);
    if (
      (await rpc("button_attach", {
        ...attempt,
        transactionId: payment.transactionId,
      })) !== true
    )
      throw unavailable();
    return payment;
  } catch (error) {
    // Solo se libera una reserva si nunca se autorizó la entrega del token al cliente.
    await rpc("button_abort", attempt).catch(() => {});
    throw error;
  }
}

export function createIpnHandler(rpc: Rpc) {
  return async (req: IncomingMessage, res: ServerResponse) => {
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("X-Robots-Tag", "noindex, nofollow");
    const send = (code: number) => {
      res.statusCode = code;
      res.end(JSON.stringify({ success: code === 200 }));
    };
    if (req.method !== "GET") {
      res.setHeader("Allow", "GET");
      return send(405);
    }
    try {
      const cfg = config(true);
      const query = new URL(req.url || "/", cfg.domain).searchParams;
      const [orderId, status, domain, hash] = [
        "orderId",
        "status",
        "domain",
        "hash",
      ].map((name) =>
        query.getAll(name).length === 1 ? query.get(name)! : "",
      );
      if (
        !/^[A-Z0-9]{14,15}$/.test(orderId) ||
        !/^[ERCX]$/.test(status) ||
        !domain ||
        !/^[a-f0-9]{64}$/i.test(hash)
      )
        return send(400);
      const signature = createHmac("sha256", cfg.key)
        .update(orderId + status + domain)
        .digest();
      if (
        domain !== cfg.domain ||
        !timingSafeEqual(signature, Buffer.from(hash, "hex"))
      )
        return send(403);
      // Las órdenes privadas usan 14 caracteres. Las de la tienda siempre usan 15.
      const privatePayment = orderId.length === 14;
      if (privatePayment && cfg.environment !== "production") return send(403);
      const success = await rpc(privatePayment ? "cent_ipn" : "button_ipn", {
        orderId,
        status,
        environment: cfg.environment,
      });
      return send(success === true ? 200 : 503);
    } catch (error) {
      return send(error instanceof Invalid ? error.status : 503);
    }
  };
}
