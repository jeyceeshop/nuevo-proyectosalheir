import { afterAll, beforeAll, expect, test } from "vitest";
import { randomUUID } from "node:crypto";
import { createServer, type Server } from "node:http";
import { generatePin, strongPin } from "../server/auth";
import { testDatabase } from "./postgres";
import { createHandler } from "../server/handler";
import type { Snapshot, Office } from "../src/types";

let server: Server, endpoint: string;
const password = randomUUID();
let db: Awaited<ReturnType<typeof testDatabase>>;
let pin = generatePin();
while (!pin.startsWith("0")) pin = generatePin();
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
      headers: {
        "content-type": "application/json",
        "X-Alheir": "1",
        origin: endpoint,
        cookie,
      },
      body: JSON.stringify({ action, ...body }),
    });
    const set = r.headers.get("set-cookie");
    if (set) {
      expect(set).toMatch(/HttpOnly; Secure; SameSite=Strict/);
      cookie = set.split(";")[0];
    }
    const result = await r.json();
    expect(r.status, result.error).toBe(status);
    return result as {
      pin: string;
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
  db = await testDatabase();
  await db.activate(pin);
  server = createServer(createHandler(db.rpc));
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const address = server.address();
  if (!address || typeof address === "string") throw Error("Puerto");
  endpoint = "http://127.0.0.1:" + address.port;
  process.env.PUBLIC_SITE_URL = endpoint;
  await admin("adminLogin", { pin });
  await user("register", { profile: customer, password, admin: true });
}, 30000);
afterAll(async () => {
  server.close();
  await db.pg.close();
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
      headers: {
        "content-type": "application/json",
        "x-alheir": "1",
        origin: endpoint,
      },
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
test("consulta, resolución y persistencia de pedidos en PostgreSQL", async () => {
  await user("message", {
    topic: "Soporte",
    fields: { Asunto: "Mi caso", Mensaje: "Prueba de soporte" },
  });
  const { office } = await admin("load", { office: true });
  const id = office.inbox[0].id;
  await admin("resolve", { id, closed: true });
  expect((await user("load")).store.requests).toEqual(["Soporte · Resuelta"]);
  expect(
    (await db.pg.query("select id from alheir.tickets")).rows,
  ).toHaveLength(2);
  expect(
    (
      await db.pg.query(
        "select jsonb_array_length(products) as n from alheir.shop",
      )
    ).rows[0],
  ).toEqual({ n: 217 });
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

test("el acceso al panel admite exactamente seis dígitos, incluido el cero inicial", async () => {
  const client = browser();
  for (const value of ["12345", "1234567", "12345x", 123456, null]) {
    await client("adminLogin", { pin: value }, 400);
  }
  await db.pg.exec("delete from alheir.limits");
  await client("login", { email: staff, password }, 401);
  expect((await client("load", { office: true })).office).toBeUndefined();
  await client("adminLogin", { pin });
  const { store, office } = await client("load", { office: true });
  expect(store.isAdmin).toBe(true);
  expect(store.user).toBeNull();
  expect(office).toBeDefined();
  await client("logout");
  expect((await client("load", { office: true })).office).toBeUndefined();
});
test("cinco PIN incorrectos bloquean también otra sesión y el bloqueo caduca", async () => {
  const client = browser(),
    wrong = "9" + pin.slice(1);
  for (let i = 1; i <= 5; i++) await client("adminLogin", { pin: wrong }, 401);
  await browser()("adminLogin", { pin }, 429);
  expect((await client("load")).store.isAdmin).toBe(false);
  await db.pg.exec(
    "update alheir.limits set expires=now()-interval '1 second'",
  );
  await client("adminLogin", { pin });
  expect((await client("load")).store.isAdmin).toBe(true);
});

test("RLS, secreto de activación, historial y caducidad", async () => {
  expect(
    (
      await db.pg.query(
        "select count(*)::int n from pg_tables where schemaname='alheir' and not rowsecurity",
      )
    ).rows[0],
  ).toEqual({ n: 0 });
  await db.pg.exec("set role anon");
  try {
    await expect(db.pg.query("select * from alheir.staff")).rejects.toThrow();
    await expect(
      db.pg.query("select public.alheir_rpc('office','{}')"),
    ).rejects.toThrow();
  } finally {
    await db.pg.exec("reset role");
  }
  expect(
    (await admin("load", { office: true })).office.events?.length,
  ).toBeGreaterThan(0);
  for (const bad of [
    "123456",
    "111111",
    "112233",
    "456789",
    "121212",
    "159357",
  ])
    expect(strongPin(bad)).toBe(false);
});
test("PIN único, permisos de contenido y configuración separados y secretos protegidos", async () => {
  const emp = browser();
  let ownPin = generatePin();
  while (ownPin === pin) ownPin = generatePin();
  const values = {
    name: "Contenido de prueba",
    department: "Campañas",
    permissions: ["marketing"],
    pin: ownPin,
    confirm: ownPin,
  };
  await admin("staff_create", { ...values, confirm: ownPin + "0" }, 400);
  await admin(
    "staff_create",
    { ...values, pin: "123456", confirm: "123456" },
    400,
  );
  await admin("staff_create", values);
  const rows = await db.pg.query<{ credential: string; lookup: string }>(
    "select credential,lookup from alheir.staff",
  );
  expect(rows.rows.length).toBe(2);
  expect(new Set(rows.rows.map((x) => x.credential.split(":")[0])).size).toBe(
    2,
  );
  for (const r of rows.rows) {
    expect(r.lookup).toMatch(/^[0-9a-f]{64}$/);
    expect(r.credential).toMatch(/^[0-9a-f]{32}:[0-9a-f]{128}$/);
  }
  await emp("adminLogin", { pin: ownPin });
  const { store, office } = await emp("load", { office: true });
  const config = {
    settings: { ...store.settings, Impuesto: "80" },
    payments: store.payments,
    delivery: store.delivery,
    banners: store.banners,
    coupons: { ...office.coupons, TEST5: 5 },
  };
  const revision = store.revision;
  await emp("config", { area: "settings", config, revision }, 403);
  await emp("config", { area: "marketing", config, revision });
  const current = await emp("load", { office: true });
  expect(current.store.settings.Impuesto).toBe("7");
  expect(current.office.coupons.TEST5).toBe(5);
  expect(current.office.orders).toHaveLength(0);
  await emp("logout");
}, 15000);
test("Equipo, separación de módulos en API y SQL, permisos y revocación", async () => {
  const employee = browser();
  const first = generatePin(),
    second = generatePin();
  const values = {
    name: "Gestión de pedidos",
    department: "Logística",
    permissions: ["orders"],
    pin: first,
    confirm: first,
  };
  await admin("staff_create", values);
  await admin("staff_create", values, 409);
  const ownerView = (await admin("load", { office: true })).office;
  const person = ownerView.team!.find(
    (x) => x.department === values.department,
  )!;
  expect(person).not.toHaveProperty("lookup");
  expect(person).not.toHaveProperty("credential");
  await employee("adminLogin", { pin: first });
  const office = (await employee("load", { office: true })).office;
  expect(office.team).toBeUndefined();
  expect(office.events).toBeUndefined();
  expect(office.finance).toBeUndefined();
  expect(office.inbox).toHaveLength(0);
  expect(office.users).toHaveLength(0);
  await employee("staff_create", values, 403);
  await employee(
    "stage",
    { id: office.orders[0].id, before: 0, stage: 1 },
    403,
  );
  await employee("catalog", {}, 403);
  const session = (
    await db.pg.query<{ hash: string }>(
      "select hash from alheir.sessions where employee=$1",
      [person.id],
    )
  ).rows[0].hash;
  await expect(
    db.rpc("staff_status", {
      session,
      id: person.id,
      active: false,
      version: 1,
    }),
  ).rejects.toMatchObject({ status: 403 });
  await expect(
    db.rpc("resolve", { session, id: randomUUID(), closed: true }),
  ).rejects.toMatchObject({ status: 403 });
  await admin("staff_edit", { ...person, permissions: ["inbox"] });
  expect((await employee("load")).store.isAdmin).toBe(false);
  await employee("adminLogin", { pin: first });
  await admin("staff_pin", {
    id: person.id,
    version: 2,
    pin: second,
    confirm: second,
  });
  await employee("adminLogin", { pin: first }, 401);
  expect((await employee("load")).store.isAdmin).toBe(false);
  await employee("adminLogin", { pin: second });
  const messages = (await employee("load", { office: true })).office;
  await employee("resolve", { id: messages.inbox[0].id, closed: false });
  expect(
    (await admin("load", { office: true })).office.events!.some(
      (x) => x.employee === person.id && x.module === "Consultas",
    ),
  ).toBe(true);
  await admin("staff_status", { id: person.id, version: 3, active: false });
  expect((await employee("load")).store.isAdmin).toBe(false);
  await employee("adminLogin", { pin: second }, 401);
  await admin("staff_status", { id: person.id, version: 4, active: true });
  await employee("adminLogin", { pin: second });
}, 20000);
test("el propietario delega el panel completo a una sola cuenta y puede retirarlo", async () => {
  const other = browser();
  const { pin: personal } = await admin("generate");
  await admin("staff_create", {
    name: "Cuenta de prueba",
    department: "Operaciones",
    pin: personal,
    confirm: personal,
    permissions: ["inventory"],
    owner: true,
    administrator: true,
  });
  const ownerView = (await admin("load", { office: true })).office;
  const candidate = ownerView.team!.find(
    (s) => s.department === "Operaciones",
  )!;
  const another = ownerView.team!.find((s) => s.department === "Logística")!;
  expect(candidate).toMatchObject({ owner: false, administrator: false });
  const grant = {
    id: candidate.id,
    version: candidate.version,
    administrator: true,
  };
  await other("adminLogin", { pin: personal });
  await other("staff_role", grant, 403);
  await admin("staff_role", { ...grant, administrator: "true" }, 400);
  await admin("staff_role", grant);
  expect((await other("load")).store.isAdmin).toBe(false);
  await admin("staff_role", grant, 409);
  const second = {
    id: another.id,
    version: another.version,
    administrator: true,
  };
  await admin("staff_role", second, 409);
  await other("adminLogin", { pin: personal });
  const { office } = await other("load", { office: true });
  expect(office.staff).toMatchObject({ owner: false, administrator: true });
  const current = (await admin("load", { office: true })).office;
  expect({ ...office, staff: current.staff }).toEqual(current);
  expect(office.events).toContainEqual(
    expect.objectContaining({
      employee: current.staff.id,
      action: "Asignación de rol de administrador",
    }),
  );
  await other("events", { before: office.events![0].id });
  await other("staff_role", second, 403);
  await other("staff_status", { ...current.staff, active: false }, 403);
  await other("staff_status", { ...office.staff, active: false }, 403);
  const session = (
    await db.pg.query<{ hash: string }>(
      "select hash from alheir.sessions where employee=$1",
      [candidate.id],
    )
  ).rows[0].hash;
  await expect(
    db.rpc("staff_role", { session, ...second }),
  ).rejects.toMatchObject({ status: 403 });
  await expect(
    db.rpc("staff_status", { session, ...current.staff, active: false }),
  ).rejects.toMatchObject({ status: 403 });
  await other("staff_edit", {
    ...another,
    permissions: ["products"],
    administrator: true,
  });
  const edited = (await other("load", { office: true })).office.team!.find(
    (s) => s.id === another.id,
  )!;
  expect(edited).toMatchObject({
    administrator: false,
    permissions: ["products"],
  });
  await admin("staff_role", {
    ...grant,
    version: office.staff.version,
    administrator: false,
  });
  expect((await other("load")).store.isAdmin).toBe(false);
  await other("adminLogin", { pin: personal });
  const restricted = (await other("load", { office: true })).office;
  expect(restricted.staff.permissions).toEqual(["inventory"]);
  expect(restricted.team).toBeUndefined();
  expect(restricted.finance).toBeUndefined();
  await other("events", { before: 100 }, 403);
  await admin("staff_role", { ...second, version: edited.version });
  await admin("staff_status", {
    id: edited.id,
    version: edited.version + 1,
    active: false,
  });
  await admin("staff_role", { ...second, version: edited.version + 2 }, 409);
  await admin("staff_status", {
    id: edited.id,
    version: edited.version + 2,
    active: true,
  });
  const after = (await admin("load", { office: true })).office;
  expect(after.team!.filter((s) => s.administrator)).toHaveLength(0);
  expect(after.events).toContainEqual(
    expect.objectContaining({
      employee: current.staff.id,
      action: "Retiro de rol de administrador",
    }),
  );
}, 20000);
test("recuperación exige contraseña y clave vigente de un solo uso", async () => {
  await db.pg.exec("delete from alheir.limits");
  const key = await db.issue("recover");
  const next = generatePin(),
    args = {
      key,
      password: process.env.ADMIN_PASSWORD,
      pin: next,
      confirm: next,
    };
  await guest("recover", { ...args, password: "incorrecta" }, 401);
  await db.pg.exec(
    "update alheir.activation set expires=now()-interval '1 second'",
  );
  await guest("recover", args, 401);
  args.key = await db.issue("recover");
  await guest("recover", args);
  expect((await admin("load", { office: true })).office).toBeUndefined();
  await guest("recover", args, 401);
  await admin("adminLogin", { pin: next });
  await db.pg.exec(
    "update alheir.sessions set expires=now()-interval '1 second'",
  );
  expect((await admin("load")).store.isAdmin).toBe(false);
});

test("portal apagado, origen distinto y límite global desde IP distintas", async () => {
  const client = browser();
  const r = await fetch(endpoint, {
    method: "POST",
    headers: {
      origin: "https://other.example",
      "content-type": "application/json",
      "X-Alheir": "1",
    },
    body: '{"action":"load"}',
  });
  expect(r.status).toBe(403);
  expect(r.headers.get("cache-control")).toContain("no-store");
  expect(r.headers.get("x-robots-tag")).toContain("noindex");
  process.env.PORTAL_ENABLED = "false";
  try {
    await client("adminLogin", { pin }, 403);
  } finally {
    process.env.PORTAL_ENABLED = "true";
  }
  await db.pg.exec("delete from alheir.limits");
  for (let n = 0; n < 81; n++) {
    const allowed = await db.rpc("limit", {
      bucket: "independent-" + n,
      max: 5,
      scope: "admin",
    });
    expect(allowed).toBe(n < 80);
  }
}, 10000);
