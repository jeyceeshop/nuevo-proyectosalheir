import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import { z } from "zod";
import { centProductId, centDelivery } from "../src/config/shop.js";
import type {
  Product,
  Ticket,
  Totals,
  YappyEnvironment,
} from "../src/types/index.js";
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
function config(allowCent = false) {
  const environment =
    allowCent && process.env.YAPPY_BUTTON_ENV === "centavo"
      ? "production"
      : buttonEnvironment();
  const {
    YAPPY_MERCHANT_ID: rawMerchantId,
    YAPPY_BUTTON_SECRET: secret,
    YAPPY_TEST_PHONE: phone,
    PUBLIC_SITE_URL: site,
    VERCEL_ENV: deploy,
  } = process.env;
  const merchantId = rawMerchantId?.trim();
  if (
    !environment ||
    !site ||
    (environment === "sandbox" && !/^6[0-9]{7}$/.test(phone || "")) ||
    !merchantId ||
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
async function ready(rpc: Rpc, cent = false) {
  const cfg = config(cent);
  if ((await rpc("button_ready", {})) !== true) throw unavailable();
  return cfg;
}
export async function prepareButton(rpc: Rpc, cent = false) {
  const { environment } = await ready(rpc, cent);
  return { mode: "button" as const, environment, reference: identifier() };
}
type Step = "validate/merchant" | "payment-wc";
const hints: Record<string, string> = {
  E005: "Yappy no reconoce ese celular. Revisa el número registrado en tu app.",
  E007: "Yappy ya registró esta referencia. Comprueba el movimiento antes de iniciar otra orden.",
  E009: "Yappy rechazó la longitud del identificador de la orden.",
  E010: "Yappy rechazó el desglose del importe.",
  E011: "Revisa el dominio registrado y la dirección del IPN.",
  E100: "Yappy rechazó el formato de la solicitud.",
};
function providerError(step: Step, detail: string, code?: string) {
  const stage =
    step === "validate/merchant"
      ? "Validación del comercio"
      : "Creación de la orden";
  const help =
    (code && hints[code]) ||
    (step === "validate/merchant"
      ? "Verifica que el ID y el dominio correspondan al mismo botón de producción."
      : "Consulta el estado antes de volver a pagar.");
  // No registrar ni devolver el cuerpo de la respuesta, cabeceras o tokens.
  return new Invalid(`${stage} · ${detail}. ${help}`, 503);
}
async function post(
  cfg: Config,
  path: Step,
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
    const result = await response.json().catch(() => null);
    const rawCode = String(
      result?.status?.code ?? result?.code ?? result?.error?.code ?? "",
    )
      .trim()
      .toUpperCase();
    const code = /^(?:E\d{3,5}|YP-\d{4})$/.test(rawCode) ? rawCode : undefined;
    if (!response.ok || code?.startsWith("E") || !result?.body) {
      // Mostrar solo nombres de campos conocidos, nunca valores devueltos por el proveedor.
      const diagnostic = JSON.stringify([
        result?.status?.description,
        result?.message,
        result?.errors,
        result?.error,
      ]);
      const fields = [
        "aliasYappy",
        "paymentDate",
        "merchantId",
        "orderId",
        "domain",
        "ipnUrl",
        "discount",
        "taxes",
        "subtotal",
        "total",
      ].filter((field) =>
        new RegExp("\\b" + field + "\\b", "i").test(diagnostic),
      );
      const details = [
        code,
        !response.ok ? "HTTP " + response.status : "",
        fields.length ? "Revisar " + fields.join(", ") : "",
      ]
        .filter(Boolean)
        .join(" · ");
      throw providerError(
        path,
        details || "Respuesta incompleta de Yappy",
        code,
      );
    }
    return result.body as unknown;
  } catch (err) {
    if (err instanceof Invalid) throw err;
    throw providerError(
      path,
      err instanceof Error && err.name === "TimeoutError"
        ? "Yappy tardó demasiado en responder"
        : "No se pudo conectar con Yappy",
    );
  }
}
const token = z.string().trim().min(1);
async function validate(cfg: Config) {
  const response = await post(cfg, "validate/merchant", {
    merchantId: cfg.merchantId,
    urlDomain: cfg.domain,
  });
  const parsed = z
    .object({
      token,
      epochTime: z.coerce.number().int().positive().optional().catch(undefined),
    })
    .safeParse(response);
  if (!parsed.success)
    throw providerError("validate/merchant", "Falta la autorización de Yappy");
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
    .object({
      transactionId: z.union([
        token.max(128),
        z.number().int().positive().transform(String),
      ]),
      documentName: token,
      token,
    })
    .safeParse(response);
  if (!payment.success) {
    const field = payment.error.issues[0]?.path[0];
    const label =
      field === "transactionId"
        ? "identificador"
        : field === "documentName"
          ? "documento"
          : "token";
    throw providerError(
      "payment-wc",
      "Yappy devolvió un " + label + " de pago inválido",
    );
  }
  if (payment.data.token === merchant.token)
    throw providerError(
      "payment-wc",
      "No se recibió un token independiente para el botón",
    );
  return payment.data;
}

// La sesión de pago solo permite esta operación. No se acepta un importe del navegador.
export async function centAction(
  rpc: Rpc,
  session: string,
  action: string,
  next?: string,
  aliasYappy?: unknown,
) {
  if (
    !session ||
    process.env.PORTAL_ENABLED !== "true" ||
    process.env.YAPPY_BUTTON_ENV !== "centavo"
  )
    throw new Invalid("Acceso privado no disponible.", 403);
  if (
    action === "centDiagnostics" ||
    action === "centOwner" ||
    action === "centOpen" ||
    action === "centValidate"
  ) {
    const staff = await authorize(rpc, session, "settings");
    if (!staff.owner)
      throw new Invalid("Solo el propietario puede abrir este cobro.", 403);
    if (action === "centOwner") return rpc("cent_owner", { session });
    const cfg = config(true);
    if (action === "centDiagnostics") {
      // Solo lecturas. No crear una orden ni contactar al proveedor.
      const [shop, button] = await Promise.all([
        rpc<{
          products: Product[];
          config: { payments: string[] };
          scopedUpdates?: boolean;
        }>("pricing", {}),
        rpc("button_ready", {}),
      ]);
      const item = shop?.products.find((p) => p.id === centProductId);
      return {
        domain: cfg.domain,
        updates: shop?.scopedUpdates === true,
        product:
          !!item &&
          item.sku === centProductId &&
          item.name === "Producto de prueba" &&
          item.price === 0.01 &&
          item.stock > 0,
        method: shop?.config.payments.includes("Yappy") === true,
        button: button === true,
      };
    }
    if (action === "centValidate") {
      await limit(rpc, "cent:validate:" + staff.id, 8);
      const start = Date.now();
      const { epochTime } = await validate(cfg);
      const serverTime = Date.now();
      // Normalizar solo para comparar relojes. La orden V2 conserva el epochTime original.
      const digits = String(epochTime).length;
      const unit =
        digits === 10 ? "segundos" : digits === 13 ? "milisegundos" : null;
      const providerTime =
        epochTime && unit ? epochTime * (unit === "segundos" ? 1000 : 1) : null;
      return {
        domain: cfg.domain,
        serverTime,
        unit,
        offset:
          providerTime === null
            ? null
            : Math.round((providerTime - (start + serverTime) / 2) / 1000),
      };
    }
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
  if (typeof aliasYappy !== "string" || !/^6[0-9]{7}$/.test(aliasYappy))
    throw new Invalid(
      "Escribe el celular de Yappy con ocho dígitos, sin +507.",
    );
  const { orderId } = await rpc<{ orderId: string }>("cent_begin", { session });
  let attaching = false;
  try {
    const payment = await createPayment(
      { ...cfg, phone: aliasYappy },
      orderId,
      {
        total: "0.01",
        subtotal: "0.01",
        taxes: "0.00",
        discount: "0.00",
      },
    );
    attaching = true;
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
    const failure = attaching
      ? new Invalid(
          "Registro de la orden · No se pudo guardar la transacción en Supabase. Consulta el estado antes de volver a pagar.",
          503,
        )
      : error;
    console.warn(
      "Yappy · cobro privado",
      orderId,
      failure instanceof Invalid ? failure.message : "Error interno",
    );
    throw failure;
  }
}
export function yappyPhone(raw: unknown) {
  const phone =
    typeof raw === "string" && raw.length <= 16
      ? raw
          .trim()
          .replace(/^\+507/, "")
          .replace(/[ -]/g, "")
      : "";
  if (!/^6[0-9]{7}$/.test(phone))
    throw new Invalid(
      "Indica un celular de Yappy de ocho cifras que empiece por 6.",
    );
  return phone;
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
  const cent = process.env.YAPPY_BUTTON_ENV === "centavo";
  const cfg = config(cent);
  const args = { session, id, environment: cfg.environment };
  if (input.action === "yappyStatus") {
    await limit(rpc, "button:status:" + session, 240);
    return rpc("button_status", args);
  }
  await limit(rpc, "button:start:" + ip, 30);
  if (cfg.environment === "production") {
    // El celular de pago puede ser distinto del de facturación.
    // La RPC button_begin vuelve a verificar la sesión y bloquea intentos simultáneos.
    const snapshot = await rpc<{
      documents: Ticket[];
      isAdmin: boolean;
      config: { payments: string[] };
    }>("snapshot", { session });
    const order = snapshot?.documents.find((t) => t.id === id);
    if (
      !order ||
      !snapshot.config.payments.includes("Yappy") ||
      order.yappy?.mode !== "button" ||
      order.yappy.environment !== cfg.environment
    )
      throw new Invalid(
        "El pago con Yappy no está disponible para este pedido.",
        403,
      );
    if (
      cent &&
      (snapshot.isAdmin ||
        order.items.length !== 1 ||
        order.items[0].id !== centProductId ||
        order.items[0].qty !== 1 ||
        order.items[0].price !== 0.01 ||
        order.customer.Entrega !== centDelivery ||
        order.totals.total !== 0.01)
    )
      throw new Invalid(
        "El botón solo admite el producto de prueba de B/.0.01.",
        403,
      );
    cfg.phone = yappyPhone(input.payerPhone ?? order.customer.Teléfono);
    await limit(rpc, (cent ? "cent" : "button") + ":phone:" + cfg.phone, 3);
  }
  if (cent) {
    await limit(rpc, "cent:ip:" + ip, 6);
    await limit(rpc, "cent:global", 30);
  }
  const orderId = identifier();
  const attempt = { orderId, environment: cfg.environment };
  const totals = await rpc<Totals>("button_begin", { ...args, orderId });
  try {
    if (
      cent &&
      (totals.total !== 0.01 ||
        totals.subtotal !== 0.01 ||
        totals.shipping ||
        totals.tax ||
        totals.discount)
    )
      throw unavailable();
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
