import { randomBytes, randomUUID } from "node:crypto";
import type { Client } from "@libsql/client";
import { z } from "zod";
import type {
  Product,
  Fields,
  Ticket,
  Office,
  Snapshot,
  Message,
} from "../src/types/index.js";
import { company, contact, schema } from "../src/services/fields.js";
import { productImage } from "../src/services/catalog.js";
import { totals } from "../src/services/cart.js";
import { ticket } from "../src/services/orders.js";
import { stockOf } from "../src/services/inventory.js";
import { payments, delivery, stages, settings } from "../src/config/shop.js";
import { groups } from "../src/data/catalog.js";
import geo from "../src/data/panama.json" with { type: "json" };
import {
  write,
  configuration,
  productRows,
  current,
  log,
  type Db,
} from "./db.js";
import { Invalid, session, type Identity, emailSchema } from "./auth.js";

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
    home
      ? [
          "Edificio o residencia",
          "Apartamento",
          "Referencias",
          "Instrucciones de entrega",
        ]
      : [],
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
export async function place(
  db: Client,
  identity: Identity | null,
  hash: string,
  input: Input,
) {
  const quote = input.action === "quote",
    lines = z.array(lineSchema).min(1).max(100).parse(input.lines);
  const customer = customerData(input.customer, quote);
  const nonce = z.uuid().parse(input.nonce);
  const owner = identity?.owner || "guest:" + randomUUID();
  return write(db, async (tx) => {
    const existing = (
      await tx.execute({
        sql: "SELECT owner,id FROM tickets WHERE nonce=?",
        args: [nonce],
      })
    ).rows[0];
    if (existing) {
      if (existing.owner !== owner)
        throw new Invalid("Solicitud ya procesada.", 409);
      return { id: String(existing.id) };
    }
    const { config } = await current(tx);
    const home = customer.Entrega === delivery[1];
    if (
      !quote &&
      (!config.delivery.includes(customer.Entrega) ||
        !config.payments.includes(customer.Pago) ||
        (home && customer.Pago === payments[3]))
    )
      throw new Invalid("Revisa la entrega y el método de pago.");
    const discount = quote ? 0 : percent(config.coupons, input.coupon);
    if (!quote && input.coupon && !discount)
      throw new Invalid("El cupón ya no está activo.", 409);
    const ids = [...new Set(lines.map((x) => x.id))];
    const rows = await tx.execute({
      sql:
        "SELECT data FROM products WHERE id IN (" +
        ids.map(() => "?").join(",") +
        ")",
      args: ids,
    });
    const products: Product[] = rows.rows.map((row) =>
      JSON.parse(String(row.data)),
    );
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
        await tx.execute({
          sql: "UPDATE products SET data=? WHERE id=?",
          args: [JSON.stringify(stockOf(p, p.stock - count)), p.id],
        });
      }
    }
    const v = totals(
      lines,
      products,
      discount,
      home ? Number(config.settings.Envío) : 0,
      Number(config.settings.Impuesto),
    );
    if (v.total !== input.expectedTotal)
      throw new Invalid(
        "El total cambió. Revisa el importe actualizado antes de confirmar.",
        409,
      );
    const prefix = quote ? "COT" : "PA",
      id = prefix + "-" + randomBytes(10).toString("hex").toUpperCase();
    const document = {
      ...ticket(prefix, customer, lines, products, v),
      id,
      date: new Date().toLocaleString("es-PA", { timeZone: "America/Panama" }),
    };
    await tx.execute({
      sql: "INSERT INTO tickets VALUES(?,?,?,?)",
      args: [id, owner, nonce, JSON.stringify(document)],
    });
    if (!quote) {
      await log(
        tx,
        "Tienda",
        "Salida " +
          id +
          " · " +
          lines.map((x) => x.id + " × " + x.qty).join(", "),
      );
      await tx.execute("UPDATE shop SET revision=revision+1");
    }
    const token = identity ? undefined : await session(tx, owner, hash);
    return { id, token };
  });
}
export async function snapshot(
  db: Client,
  identity: Identity | null,
  input: Input,
) {
  const admin = input.office === true && !!identity?.admin,
    owner = identity?.owner || "";
  const [shop, catalog, mine, messages, accounts, sales, inbox, history] =
    await db.batch(
      [
        "SELECT config,revision FROM shop",
        "SELECT data FROM products ORDER BY position",
        {
          sql: "SELECT document FROM tickets WHERE owner=? ORDER BY rowid DESC",
          args: [owner],
        },
        {
          sql: "SELECT topic,closed FROM inquiries WHERE owner=? ORDER BY rowid DESC",
          args: [owner],
        },
        ...(admin
          ? [
              "SELECT profile FROM accounts WHERE admin=0 ORDER BY rowid DESC",
              "SELECT document FROM tickets ORDER BY rowid DESC",
              "SELECT * FROM inquiries ORDER BY rowid DESC",
              "SELECT * FROM history ORDER BY rowid DESC LIMIT 100",
            ]
          : []),
      ],
      "read",
    );
  const {
    revision,
    config: { coupons, ...config },
  } = configuration(shop.rows[0]);
  function split(rows: typeof mine.rows) {
    const tickets: Ticket[] = rows.map((r) => JSON.parse(String(r.document)));
    return {
      orders: tickets.filter((t) => t.id.startsWith("PA-")),
      quotes: tickets.filter((t) => t.id.startsWith("COT-")),
    };
  }
  const store: Snapshot = {
    ...config,
    revision,
    ...split(mine.rows),
    products: catalog.rows.map((r) => JSON.parse(String(r.data))),
    couponPercent: percent(coupons, input.coupon),
    user: identity?.user || null,
    isAdmin: !!identity?.admin,
    requests: messages.rows.map(
      (r) => r.topic + " · " + (r.closed ? "Resuelta" : "Recibida"),
    ),
  };
  const office: Office | undefined = admin
    ? {
        ...split(sales.rows),
        coupons,
        users: accounts.rows.map((r) => JSON.parse(String(r.profile))),
        moves: history.rows.map(
          (r) => r.created + " · " + r.actor + " · " + r.description,
        ),
        inbox: inbox.rows.map((r): Message => ({
          id: String(r.id),
          date: String(r.created),
          topic: String(r.topic),
          text: String(r.body),
          email: String(r.email),
          closed: !!r.closed,
        })),
      }
    : undefined;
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
export async function manage(db: Client, who: Identity, input: Input) {
  if (!who.admin) throw new Invalid("Acceso restringido.", 403);
  const actor = who.user!.Correo;
  await write(db, async (tx) => {
    if (input.action === "stage" || input.action === "cancel") {
      const id = text.parse(input.id);
      const row = (
        await tx.execute({
          sql: "SELECT document FROM tickets WHERE id=?",
          args: [id],
        })
      ).rows[0];
      if (!row || !id.startsWith("PA-"))
        throw new Invalid("Pedido no encontrado.", 404);
      const doc: Ticket = JSON.parse(String(row.document));
      if (doc.cancelled)
        throw new Invalid("Este pedido ya fue cancelado.", 409);
      if (input.action === "cancel") {
        if (doc.stage !== 0)
          throw new Invalid(
            "Solo puedes cancelar pedidos pendientes de pago.",
            409,
          );
        for (const item of doc.items) {
          const product = (
            await tx.execute({
              sql: "SELECT data FROM products WHERE id=?",
              args: [item.id],
            })
          ).rows[0];
          if (!product)
            throw new Invalid(
              "Restaura el producto " + item.id + " antes de cancelar.",
            );
          const p: Product = JSON.parse(String(product.data));
          await tx.execute({
            sql: "UPDATE products SET data=? WHERE id=?",
            args: [JSON.stringify(stockOf(p, p.stock + item.qty)), p.id],
          });
        }
        await tx.execute("UPDATE shop SET revision=revision+1");
        await tx.execute({
          sql: "UPDATE tickets SET document=? WHERE id=?",
          args: [JSON.stringify({ ...doc, cancelled: true }), id],
        });
        await log(tx, actor, "Cancelación y reposición · " + id);
        return;
      }
      const stage = z
        .number()
        .int()
        .min(0)
        .max(stages.length - 1)
        .parse(input.stage);
      if (stage > doc.stage + 1)
        throw new Invalid("Confirma el estado anterior.");
      if (doc.stage !== input.before)
        throw new Invalid(
          "El estado ya cambió. Compruébalo antes de guardar.",
          409,
        );
      await tx.execute({
        sql: "UPDATE tickets SET document=? WHERE id=?",
        args: [JSON.stringify({ ...doc, stage }), id],
      });
      await log(tx, actor, id + " · " + stages[stage]);
      return;
    }
    if (input.action === "resolve") {
      const closed = z.boolean().parse(input.closed),
        id = z.uuid().parse(input.id);
      const r = await tx.execute({
        sql: "UPDATE inquiries SET closed=? WHERE id=?",
        args: [+closed, id],
      });
      if (!r.rowsAffected) throw new Invalid("Consulta no encontrada.", 404);
      await log(tx, actor, (closed ? "Cierre " : "Reapertura ") + id);
      return;
    }
    const { revision } = await current(tx);
    if (input.revision !== revision)
      throw new Invalid(
        "Hay cambios más recientes. Vuelve a abrir esta sección para revisarlos.",
        409,
      );
    if (input.action === "catalog") {
      const list = z
        .array(productSchema)
        .min(1)
        .max(2500)
        .parse(input.products);
      if (
        new Set(list.map((x) => x.sku)).size !== list.length ||
        new Set(list.map((x) => x.id)).size !== list.length
      )
        throw new Invalid("Hay identificadores duplicados.");
      const previous = new Map(
        (await tx.execute("SELECT id,data FROM products")).rows.map((x) => [
          x.id,
          JSON.parse(String(x.data)) as Product,
        ]),
      );
      const changes: string[] = [];
      const products = list.map((p) => {
        const old = previous.get(p.id);
        previous.delete(p.id);
        if (!old || old.stock !== p.stock || old.price !== p.price)
          changes.push(
            p.sku +
              " · " +
              (old ? old.stock + " → " : "") +
              p.stock +
              " uds. · $" +
              p.price,
          );
        return old && old.stock === p.stock && old.warehouse === p.warehouse
          ? { ...p, inventory: old.inventory }
          : stockOf(p, p.stock);
      });
      if (previous.size) {
        const pending = await tx.execute(
          "SELECT document FROM tickets WHERE id LIKE 'PA-%' AND json_extract(document,'$.stage')=0 AND coalesce(json_extract(document,'$.cancelled'),0)=0",
        );
        for (const row of pending.rows) {
          const ticket: Ticket = JSON.parse(String(row.document));
          if (ticket.items.some((item) => previous.has(item.id)))
            throw new Invalid(
              "Hay unidades reservadas en el pedido " +
                ticket.id +
                ". Resuelve el pedido antes de eliminar el producto.",
            );
        }
      }
      for (const old of previous.values()) changes.push("Baja " + old.sku);
      await tx.execute("DELETE FROM products");
      await tx.batch(productRows(products));
      await log(
        tx,
        actor,
        changes.length > 12
          ? "Actualización de " + changes.length + " referencias"
          : changes.join(", ") || "Edición de catálogo",
      );
    } else if (input.action === "config") {
      const config = configurationSchema.parse(input.config);
      await tx.execute({
        sql: "UPDATE shop SET config=?",
        args: [JSON.stringify(config)],
      });
      await log(tx, actor, "Actualización de configuración o promociones");
    } else throw new Invalid("Operación desconocida.");
    await tx.execute("UPDATE shop SET revision=revision+1");
  });
}

export async function message(db: Db, who: Identity | null, input: Input) {
  const topic = z
    .enum(["Contacto", "Soporte", "Garantías", "Devoluciones", "Boletín"])
    .parse(input.topic);
  const open = topic === "Contacto" || topic === "Boletín";
  if (!open && !who?.user) throw new Invalid("Inicia sesión.", 401);
  const keys =
    topic === "Boletín"
      ? ["Correo"]
      : topic === "Contacto"
        ? ["Nombre", "Correo", "Mensaje"]
        : topic === "Soporte"
          ? ["Asunto", "Mensaje"]
          : ["Número de pedido", "Producto", "Motivo"];
  const v = fields(input.fields, keys);
  await db.execute({
    sql: "INSERT INTO inquiries VALUES(?,?,?,?,?,?,0)",
    args: [
      randomUUID(),
      who?.owner ?? null,
      open ? v.Correo : who!.user!.Correo,
      topic,
      Object.entries(v)
        .filter(([key]) => key !== "Correo")
        .map(([key, value]) => key + " · " + value)
        .join("\n"),
      new Date().toISOString(),
    ],
  });
}
