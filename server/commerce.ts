import {
  yappyPhone,
  prepareButton,
  buttonEnvironment,
  amounts,
} from "./yappy-button.js";
import { prepareYappy } from "./yappy.js";
import { randomBytes } from "node:crypto";

import { z } from "zod";
import type {
  Product,
  Fields,
  Ticket,
  Office,
  Snapshot,
  ShopConfig,
} from "../src/types/index.js";
import { company, contact, schema } from "../src/services/fields.js";
import { productImage } from "../src/services/catalog.js";
import { totals } from "../src/services/cart.js";
import { ticket } from "../src/services/orders.js";
import { stockOf } from "../src/services/inventory.js";
import {
  centProductId,
  centDelivery,
  payments,
  delivery,
  stages,
  settings,
} from "../src/config/shop.js";
import { groups } from "../src/data/catalog.js";
import geo from "../src/data/panama.json" with { type: "json" };
import { Invalid, type Rpc, type Config } from "./db.js";
import { authorize, mac, emailSchema } from "./auth.js";
import { can, fullAccess } from "../src/services/permissions.js";
export type Input = Record<string, unknown>;
export const profileFields = [
  ...contact,
  "Provincia",
  "Distrito",
  "Dirección",
  "Dirección de facturación",
  "Correo de facturación",
];
const fieldsSchema = z.record(z.string().max(60), z.string().trim().max(254));
export function fields(
  value: unknown,
  required: string[],
  optional: string[] = [],
) {
  const input = fieldsSchema.parse(value),
    result: Fields = {};
  for (const k of [...required, ...optional]) {
    if (!input[k] && !required.includes(k)) continue;
    result[k] = schema(k).parse(input[k]);
  }
  if (result.Correo) result.Correo = emailSchema.parse(result.Correo);
  return result;
}

function customerData(data: unknown, quote: boolean) {
  if (quote)
    return fields(data, [...contact, ...company, "Necesidades específicas"]);
  const input = fieldsSchema.parse(data),
    home = input.Entrega === delivery[1];
  const customer = fields(
    input,
    [
      ...contact,
      "Tipo de documento",
      "Documento",
      "Tipo",
      "Dirección de facturación",
      "Correo de facturación",
      "Entrega",
      "Pago",
      ...(input.Tipo === "Empresa" ? company : []),
      ...(home
        ? ["Provincia", "Distrito", "Corregimiento", "Dirección", "Calle"]
        : []),
    ],
    [
      "Código postal",
      "Notas del pedido",
      ...(home
        ? [
            "Edificio o residencia",
            "Apartamento",
            "Referencias",
            "Instrucciones de entrega",
          ]
        : []),
    ],
  );
  if (
    !["Cédula", "Pasaporte"].includes(customer["Tipo de documento"]) ||
    !["Empresa", "Persona natural"].includes(customer.Tipo)
  )
    throw new Invalid("Revisa el documento y la facturación.");
  const regions: Record<string, Record<string, string[]>> = geo;
  const cities = regions[customer.Provincia]?.[customer.Distrito];
  if (
    home &&
    (!Array.isArray(cities) || !cities.includes(customer.Corregimiento))
  )
    throw new Invalid("Selecciona una ubicación válida.");
  return customer;
}
export function percent(coupons: Record<string, number>, code: unknown) {
  return typeof code === "string" && Object.hasOwn(coupons, code)
    ? coupons[code]
    : 0;
}
const lineSchema = z.object({
  id: z.string().max(80),
  qty: z.number().int().min(1).max(999),
  variant: z.string().max(100),
});
type Pricing = { config: Config; revision: number; products: Product[] };
export async function pricing(rpc: Rpc) {
  const price = await rpc<Pricing | null>("pricing", {});
  if (!price) throw new Invalid("Inicializa el catálogo de la tienda.", 503);
  return price;
}
export async function place(rpc: Rpc, session: string, input: Input) {
  const quote = input.action === "quote",
    lines = z.array(lineSchema).min(1).max(100).parse(input.lines);
  const cent = lines.some((x) => x.id === centProductId);
  if (
    cent &&
    (process.env.YAPPY_BUTTON_ENV !== "centavo" ||
      quote ||
      lines.length !== 1 ||
      lines[0].qty !== 1 ||
      lines[0].variant ||
      input.coupon ||
      input.acceptedTerms !== true)
  )
    throw new Invalid(
      "Compra una unidad del producto de prueba sin cupón y acepta los términos.",
    );
  const customer = customerData(input.customer, quote);
  if (
    !quote &&
    customer.Pago === "Yappy" &&
    (cent || buttonEnvironment() === "production")
  )
    yappyPhone(input.payerPhone ?? customer.Teléfono);
  if (cent) {
    if (customer.Pago !== "Yappy" || customer.Entrega !== centDelivery)
      throw new Invalid(
        "El producto de prueba se paga con Yappy y no requiere envío.",
      );

    if (session) {
      const prior = await rpc<{ documents: Ticket[]; isAdmin: boolean }>(
        "snapshot",
        { session },
      );
      if (prior.isAdmin)
        throw new Invalid(
          "Cierra la sesión de administración antes de comprar.",
          403,
        );
      if (
        prior.documents.some(
          (t) =>
            t.yappyStatus === "pending" &&
            t.items.some((i) => i.id === centProductId),
        )
      )
        throw new Invalid(
          "Ya tienes un pago pendiente. Revisa tu pedido antes de iniciar otro.",
          409,
        );
    }
  }
  const nonce = z.uuid().parse(input.nonce);
  const { config, revision, products: catalog } = await pricing(rpc);
  const home = customer.Entrega === delivery[1];
  if (
    !quote &&
    ((!cent && !config.delivery.includes(customer.Entrega)) ||
      !config.payments.includes(customer.Pago) ||
      (home && customer.Pago === payments[3]))
  )
    throw new Invalid("Revisa la entrega y el método de pago.");
  const discount = quote ? 0 : percent(config.coupons, input.coupon);
  if (!quote && input.coupon && !discount)
    throw new Invalid("El cupón ya no está activo.", 409);
  const ids = [...new Set(lines.map((x) => x.id))];
  const products = catalog.filter((p) => ids.includes(p.id));
  if (products.length !== ids.length)
    throw new Invalid(
      "Un producto ya no está disponible. Actualiza el carrito.",
      409,
    );
  for (const p of products) {
    const items = lines.filter((x) => x.id === p.id);
    if (
      items.some(
        (x) =>
          !(p.variants.length
            ? p.variants.includes(x.variant) || (quote && !x.variant)
            : !x.variant),
      )
    )
      throw new Invalid("Selecciona una variante válida.", 409);
    const count = items.reduce((total, x) => total + x.qty, 0);
    if (!quote) {
      if (count > p.stock)
        throw new Invalid(
          "Existencias insuficientes para " + p.sku + ". Revisa el carrito.",
          409,
        );
      Object.assign(p, stockOf(p, p.stock - count));
    }
  }
  const v = totals(
    lines,
    products,
    discount,
    home ? Number(config.settings.Envío) : 0,
    Number(config.settings.Impuesto),
  );
  if (
    cent &&
    (v.total !== 0.01 ||
      v.subtotal !== 0.01 ||
      products[0].sku !== centProductId ||
      products[0].name !== "Producto de prueba")
  )
    throw new Invalid("El producto de prueba no está disponible.", 409);
  if (v.total !== input.expectedTotal)
    throw new Invalid(
      "El total cambió. Revisa el importe actualizado antes de confirmar.",
      409,
    );
  const prefix = quote ? "COT" : "PA",
    id = prefix + "-" + randomBytes(10).toString("hex").toUpperCase();
  let yappy;
  if (!quote && customer.Pago === "Yappy") {
    if (cent) {
      yappy = await prepareButton(rpc, true);
    } else if (
      process.env.YAPPY_BUTTON_ENV &&
      process.env.YAPPY_BUTTON_ENV !== "off" &&
      process.env.YAPPY_BUTTON_ENV !== "centavo"
    ) {
      amounts(v);
      yappy = await prepareButton(rpc);
    } else if (process.env.YAPPY_ENABLED === "true")
      yappy = await prepareYappy(rpc);
  }
  const document = {
    ...(yappy && { yappy }),
    ...ticket(prefix, customer, lines, products, v),
    id,
    date: new Date().toLocaleString("es-PA", { timeZone: "America/Panama" }),
  };
  const token = randomBytes(32).toString("hex");
  const result = await rpc<{ id: string; guest?: boolean }>("place", {
    session,
    nonce,
    revision,
    document,
    products: quote ? undefined : catalog,
    next: mac("session", token),
  });
  return { id: result.id, token: result.guest ? token : undefined };
}
function split(documents: Ticket[]) {
  return {
    orders: documents.filter((t) => t.id.startsWith("PA-")),
    quotes: documents.filter((t) => t.id.startsWith("COT-")),
  };
}
export async function snapshot(rpc: Rpc, session: string, input: Input) {
  const result = await rpc<
    Snapshot & { config: ShopConfig; documents: Ticket[] }
  >("snapshot", {
    session,
    coupon: typeof input.coupon === "string" ? input.coupon.slice(0, 20) : "",
  });
  if (!result) throw new Invalid("Inicializa el catálogo de la tienda.", 503);
  const { config, documents, ...base } = result;
  const store: Snapshot = {
    ...base,
    ...config,
    ...split(documents),
    centCheckout:
      process.env.YAPPY_BUTTON_ENV === "centavo" &&
      config.payments.includes("Yappy") &&
      base.products.some(
        (p) =>
          p.id === centProductId &&
          p.sku === centProductId &&
          p.name === "Producto de prueba" &&
          p.price === 0.01,
      ),
    yappyEnabled: process.env.YAPPY_ENABLED === "true",
    yappyButton: buttonEnvironment(),
  };
  if (!store.centCheckout && !(store.isAdmin && input.office === true))
    store.products = store.products.filter((p) => p.id !== centProductId);
  if (process.env.PORTAL_ENABLED !== "true" && store.isAdmin) {
    store.isAdmin = false;
    store.adminExpiresAt = 0;
    store.orders = [];
    store.quotes = [];
    store.requests = [];
  }
  if (!store.isAdmin || input.office !== true) return { store };
  const staff = await authorize(rpc, session, "office");
  const data = await rpc<Office & { documents: Ticket[] }>("office", {
    session,
  });
  if (staff.id !== data.staff.id || staff.version !== data.staff.version)
    throw new Invalid("Tu sesión cambió. Vuelve a entrar.", 403);
  const { orders, quotes } = split(data.documents);
  const office: Office = {
    staff,
    centavo: staff.owner && process.env.YAPPY_BUTTON_ENV === "centavo",
    database: data.database,
    orders: can(staff, "orders") ? orders : [],
    quotes: can(staff, "quotes") ? quotes : [],
    users: can(staff, "customers") ? data.users : [],
    inbox: can(staff, "inbox") ? data.inbox : [],
    moves: can(staff, "inventory") ? data.moves : [],
    coupons: can(staff, "marketing") ? data.coupons : {},
    finance: can(staff, "finance") ? data.finance : undefined,
    team: fullAccess(staff) ? data.team : undefined,
    events: fullAccess(staff) ? data.events : undefined,
  };
  return { store, office };
}

const text = z.string().trim().min(1).max(250);
const productSchema = z
  .object({
    id: z.string().regex(/^ALH-[\w-]{1,70}$/),
    sku: z.string().regex(/^ALH-[\w-]{1,70}$/),
    name: text,
    brand: text,
    mpn: z.string().max(150),
    category: text,
    sub: text,
    price: z.number().positive().max(10000000),
    old: z.number().positive().optional(),
    stock: z.number().int().min(0).max(1000000),
    warehouse: z.enum(["Propia", "Externa"]),
    inventory: text,
    short: text,
    description: z.string().min(1).max(5000),
    specs: fieldsSchema,
    variants: z.array(text.max(100)).max(50),
    images: z.array(z.string().refine(productImage)).min(1).max(8),
    warranty: z.string().max(500),
    related: z.array(text).max(50),
    tags: z.array(z.string().max(120)).max(50),
    date: text,
    featured: z.boolean().optional(),
  })
  .refine(
    (p) =>
      Object.hasOwn(groups, p.category) &&
      groups[p.category].includes(p.sub) &&
      (!p.old || p.old > p.price) &&
      Math.abs(p.price * 100 - Math.round(p.price * 100)) < 0.000001,
  );
const bannerSchema = z.object({
  title: text.max(100),
  cta: text.max(48),
  tag: text.max(60),
  active: z.boolean(),
  to: z
    .string()
    .max(300)
    .regex(/^\/[a-z0-9/?&=%_.-]+$/i)
    .refine((x) => !x.startsWith("//")),
  img: z.string().regex(/^\/img\/(hero|b[1-4])\.webp$/),
});
const configurationSchema = z.object({
  settings: z
    .record(z.string(), z.string().max(275000))
    .refine(
      (v) =>
        Object.keys(settings).every(
          (k) =>
            typeof v[k] === "string" && (k === "Logo" || v[k].length <= 250),
        ) &&
        !!v.Empresa.trim() &&
        /^#[a-f0-9]{6}$/i.test(v.Color) &&
        [v.Impuesto, v.Envío].every(
          (x) => /^\d{1,3}(\.\d{1,2})?$/.test(x) && Number(x) <= 100,
        ) &&
        (v.Logo === "/bird.svg" ||
          /^data:image\/(png|webp);base64,[A-Za-z0-9+/]+=*$/.test(v.Logo)),
    ),
  banners: z
    .array(bannerSchema)
    .min(1)
    .max(10)
    .refine((b) => b.some((x) => x.active)),
  delivery: z.array(z.enum(delivery)).min(1).max(2),
  payments: z
    .array(z.enum(payments))
    .min(1)
    .max(4)
    .refine((v) => v.some((x) => x !== payments[3])),
  coupons: z.record(
    z.string().regex(/^[A-Z0-9]{3,20}$/),
    z.number().int().min(1).max(99),
  ),
});
export async function manage(rpc: Rpc, session: string, input: Input) {
  const op = input.action;
  if (op === "cancel" || op === "stage") {
    const actor = await authorize(rpc, session, "orders");
    const id = text.parse(input.id);
    if (op === "cancel") return rpc(op, { session, id });
    const status = z
      .number()
      .int()
      .min(0)
      .max(stages.length - 1);
    const stage = status.parse(input.stage),
      before = status.parse(input.before);
    if ((stage === 0 || before === 0) && !can(actor, "payments"))
      throw new Invalid("No tienes permiso para confirmar pagos.", 403);
    return rpc(op, { session, id, stage, before });
  }
  if (op === "resolve") {
    await authorize(rpc, session, "inbox");
    return rpc(op, {
      session,
      id: z.uuid().parse(input.id),
      closed: z.boolean().parse(input.closed),
    });
  }
  if (op === "catalog") {
    await authorize(rpc, session, "products");
    const products = z
      .array(productSchema)
      .min(1)
      .max(2500)
      .parse(input.products);
    if (
      new Set(products.map((p) => p.sku)).size !== products.length ||
      new Set(products.map((p) => p.id)).size !== products.length
    )
      throw new Invalid("Hay identificadores duplicados.");
    return rpc(op, {
      session,
      revision: z.number().int().parse(input.revision),
      products: products.map((p) => stockOf(p, p.stock)),
    });
  }
  if (op === "config") {
    const area = input.area === "marketing" ? "marketing" : "settings";
    await authorize(rpc, session, area);
    const config = configurationSchema.parse(input.config);
    return rpc(op, {
      session,
      revision: z.number().int().parse(input.revision),
      area,
      config,
    });
  }
  throw new Invalid("Acceso restringido.", 403);
}

export async function message(rpc: Rpc, session: string, input: Input) {
  const topic = z
    .enum(["Contacto", "Soporte", "Garantías", "Devoluciones", "Boletín"])
    .parse(input.topic);
  const open = topic === "Contacto" || topic === "Boletín";

  const keys =
    topic === "Boletín"
      ? ["Correo"]
      : topic === "Contacto"
        ? ["Nombre", "Correo", "Mensaje"]
        : topic === "Soporte"
          ? ["Asunto", "Mensaje"]
          : ["Número de pedido", "Producto", "Motivo"];
  const v = fields(input.fields, keys);
  await rpc("message", {
    session,
    topic,
    email: open ? v.Correo : undefined,
    body: Object.entries(v)
      .filter(([key]) => key !== "Correo")
      .map(([k, value]) => k + " · " + value)
      .join("\n"),
  });
}
