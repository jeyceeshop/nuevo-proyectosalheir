import { afterAll, beforeAll, expect, test } from "vitest";
import { mkdtempSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { randomUUID } from "node:crypto";
import { createClient } from "@libsql/client";
import { createServer, type Server } from "node:http";
import { connect, initialize, write } from "../server/db";
import { hashPassword } from "../server/auth";
import handler from "../api/shop";
import type { Snapshot, Office } from "../src/types";

let server: Server, endpoint: string;
const path = join(mkdtempSync(join(tmpdir(), "alheir-api-")), "shop.sqlite");
const password = randomUUID();
const staff = "staff@example.test";
const customer = {
  Nombre: "Rosa",
  Apellido: "Martín",
  Correo: "rosa@example.org",
  Teléfono: "66889900",
  Documento: "12345",
  "Tipo de documento": "Cédula",
  Tipo: "Persona natural",
  "Correo de facturación": "rosa@example.org",
  "Dirección de facturación": "Calle uno",
  Entrega: "Retiro en tienda",
  Pago: "Yappy",
};
function browser() {
  let cookie = "";
  return async (
    action: string,
    body: Record<string, unknown> = {},
    status = 200,
  ) => {
    const r = await fetch(endpoint, {
      method: "POST",
      headers: { "content-type": "application/json", "X-Alheir": "1", cookie },
      body: JSON.stringify({ action, ...body }),
    });
    const set = r.headers.get("set-cookie");
    if (set) {
      expect(set).toMatch(/HttpOnly; SameSite=Lax/);
      cookie = set.split(";")[0];
    }
    const result = await r.json();
    expect(r.status, result.error).toBe(status);
    return result as {
      store: Snapshot;
      office: Office;
      id: string;
      stage: number;
    };
  };
}
const admin = browser(),
  user = browser(),
  guest = browser();
beforeAll(async () => {
  delete process.env.TURSO_DATABASE_URL;
  delete process.env.TURSO_AUTH_TOKEN;
  delete process.env.VERCEL;
  process.env.ALHEIR_TEST_DB = path;
  const db = await connect();
  await db.execute({
    sql: "INSERT INTO accounts VALUES(?,?,?,?,1)",
    args: [
      randomUUID(),
      staff,
      await hashPassword(password),
      JSON.stringify({ Correo: staff }),
    ],
  });
  server = createServer(handler);
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const address = server.address();
  if (!address || typeof address === "string") throw Error("Puerto");
  endpoint = "http://127.0.0.1:" + address.port;
  await admin("login", { email: staff, password });
  await user("register", { profile: customer, password, admin: true });
});
afterAll(async () => {
  server.close();
  (await connect()).close();
});

test("solo el administrador obtiene el panel, los cupones y el historial", async () => {
  const hidden = await user("load", { office: true });
  expect(hidden.office).toBeUndefined();
  expect(hidden.store.user?.Correo).toBe(customer.Correo);
  expect(hidden.store.isAdmin).toBe(false);
  expect(hidden.store).not.toHaveProperty("coupons");
  await guest("config", {}, 403);
  await user("catalog", {}, 403);
  expect((await admin("load", { office: true })).office.users).toHaveLength(1);
  const bad = await fetch(endpoint, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: '{"action":"load"}',
  });
  expect(bad.status).toBe(403);
});
test("el perfil persiste al volver a entrar y al cerrar se invalida la sesión", async () => {
  await user("profile", {
    profile: { ...customer, Nombre: "Laura", Correo: "otro@example.org" },
  });
  await user("logout");
  expect((await user("load")).store.user).toBeNull();
  await user("login", { email: customer.Correo, password });
  expect((await user("load")).store.user?.Nombre).toBe("Laura");
});
test("un solo pedido para la última unidad, sin sobrescrituras ni duplicados", async () => {
  const {
    store: { products, revision },
  } = await admin("load");
  const product = products[0];
  product.stock = 1;
  await admin("catalog", { products, revision });
  const nonce = randomUUID(),
    lines = [{ id: product.id, variant: product.variants[0], qty: 1 }];
  const body = { customer, lines, nonce, expectedTotal: 727.59 };
  await user("order", { ...body, expectedTotal: 0 }, 409);
  await user("order", { ...body, lines: [...lines, ...lines] }, 409);
  await user("order", { ...body, coupon: "FALSO" }, 409);
  await user("order", { ...body, lines: [{ ...lines[0], qty: -1 }] }, 400);
  const attempt = async () =>
    fetch(endpoint, {
      method: "POST",
      headers: { "content-type": "application/json", "x-alheir": "1" },
      body: JSON.stringify({ ...body, action: "order", nonce: randomUUID() }),
    });
  const results = await Promise.all([attempt(), attempt()]);
  expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
  const { id } = await results.find((r) => r.ok)!.json();
  const after = await admin("load", { office: true });
  expect(after.store.products[0].stock).toBe(0);
  expect(after.office.orders).toHaveLength(1);
  expect(after.office.orders[0].totals.tax).toBe(47.6);
  expect((await user("load")).store.orders).toHaveLength(0);
  await admin("catalog", { products, revision: revision + 1 }, 409);
  await admin("stage", { id, stage: 3, before: 0 }, 400);
  await admin("stage", { id, stage: 1, before: 0 });
  await admin("cancel", { id }, 409);
  await guest("track", { id, email: "other@example.org" }, 404);
  const tracked = await guest("track", { id, email: customer.Correo });
  expect(tracked.stage).toBe(1);
  expect(tracked).not.toHaveProperty("customer");
  const quote = {
    ...body,
    customer: {
      ...customer,
      "Razón social": "Alheir",
      RUC: "123456",
      DV: "01",
      "Necesidades específicas": "Informe",
    },
  };
  const a = await user("quote", quote),
    b = await user("quote", quote);
  expect(a.id).toBe(b.id);
  expect((await user("load")).store.quotes).toHaveLength(1);
  expect((await guest("load")).store.quotes).toHaveLength(0);
});
test("consulta, resolución y datos conservados al abrir otra conexión", async () => {
  await user("message", {
    topic: "Soporte",
    fields: { Asunto: "Mi caso", Mensaje: "Prueba de soporte" },
  });
  const { office } = await admin("load", { office: true });
  const id = office.inbox[0].id;
  await admin("resolve", { id, closed: true });
  expect((await user("load")).store.requests).toEqual(["Soporte · Resuelta"]);
  const db = await initialize(createClient({ url: "file:" + path }));
  expect(
    (await db.execute("SELECT count(*) AS n FROM tickets")).rows[0].n,
  ).toBe(2);
  await expect(
    write(db, async (tx) => {
      await tx.execute("DELETE FROM products");
      throw Error("Cancelar");
    }),
  ).rejects.toThrow();
  expect(
    (await db.execute("SELECT count(*) AS n FROM products")).rows[0].n,
  ).toBeGreaterThan(200);
  db.close();
});

test("la cancelación repone el stock una sola vez y queda visible en seguimiento", async () => {
  const {
    store: { products, revision },
  } = await admin("load");
  const p = products[0];
  p.stock = 7;
  await admin("catalog", { products, revision });
  const { id } = await user("order", {
    customer,
    lines: [{ id: p.id, variant: p.variants[0], qty: 1 }],
    nonce: randomUUID(),
    expectedTotal: 727.59,
  });
  expect((await user("load")).store.products[0].stock).toBe(6);
  const changed = (await user("load")).store;
  await admin(
    "catalog",
    { revision: changed.revision, products: changed.products.slice(1) },
    400,
  );
  await user("cancel", { id }, 403);
  await admin("cancel", { id });
  await admin("cancel", { id }, 409);
  await admin("stage", { id, before: 0, stage: 1 }, 409);
  expect(await guest("track", { id, email: customer.Correo })).toHaveProperty(
    "cancelled",
    true,
  );
  expect((await user("load")).store.products[0].stock).toBe(7);
});
