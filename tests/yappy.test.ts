import { test, vi, expect } from "vitest";
import { createHmac, randomUUID } from "node:crypto";
import { testDatabase } from "./postgres";
import { authenticate, mac } from "../server/auth";
import { place, pricing, snapshot } from "../server/commerce";
import { prepareYappy, verifyYappy } from "../server/yappy";
import { totals } from "../src/services/cart";

test("Yappy Comercial vincula un crédito comprobado a un solo pedido", async () => {
  const db = await testDatabase();
  const secret = randomUUID(),
    key = randomUUID(),
    token = randomUUID();
  const alias = "comercio-local";
  const base = "https://local.yappy.com.pa";
  try {
    vi.stubEnv("YAPPY_ENABLED", "true")
      .stubEnv("YAPPY_API_URL", base)
      .stubEnv("YAPPY_API_KEY", key)
      .stubEnv("YAPPY_SECRET_KEY", secret)
      .stubEnv("YAPPY_ALIAS", alias)
      .stubEnv("YAPPY_API_KEY_HEADER", "Api-Key")
      .stubEnv("YAPPY_SECRET_KEY_HEADER", "");
    const ownerPin = await db.activate();
    const owner = mac(
      "session",
      (await authenticate(
        db.rpc,
        { action: "adminLogin", pin: ownerPin },
        "admin",
        "",
      ))!,
    );
    let collections: unknown[] = [];
    let transactions: unknown[] = [];
    let detail: unknown;
    const calls: string[] = [];
    const upstream = vi.fn(async (url: string, init: RequestInit) => {
      const path = url.substring((base + "/v1/").length);
      calls.push(path);
      const headers = new Headers(init.headers);
      expect(headers.get("Api-Key")).toBe(key);
      expect(init.redirect).toBe("error");
      const ok = (body: unknown) =>
        Response.json({ status: { code: "YP-0000" }, body });
      if (path === "session/login") {
        const date = new Date().toLocaleDateString("sv-SE", {
          timeZone: "America/Panama",
        });
        const code = createHmac("sha256", secret)
          .update(key + date)
          .digest("hex");
        expect(JSON.parse(String(init.body))).toEqual({ body: { code } });
        return ok({ state: "OPEN", token });
      }
      expect(headers.get("Authorization")).toBe("Bearer " + token);
      if (path === "collection-method") return ok({ collections });
      if (path === "movement/history") return ok({ transactions });
      if (path === "movement/MOV-01") return ok(detail);
      if (path === "session/logout") return ok({});
      throw Error("Solicitud inesperada");
    });
    vi.stubGlobal("fetch", upstream);
    await expect(prepareYappy(db.rpc)).rejects.toMatchObject({ status: 503 });
    expect(calls.at(-1)).toBe("session/logout");
    collections = [{ type: "DIRECTORIO", alias }];
    const { products } = await pricing(db.rpc);
    const product = products.find((x) => x.stock > 3)!;
    const lines = [
      { id: product.id, qty: 1, variant: product.variants[0] || "" },
    ];
    const total = totals(lines, products, 0).total;
    async function checkout() {
      const result = await place(db.rpc, "", {
        action: "order",
        nonce: randomUUID(),
        lines,
        expectedTotal: total,
        customer: {
          Nombre: "Prueba",
          Apellido: "Local",
          Correo: "cliente@example.org",
          Teléfono: "67891234",
          Documento: "12345",
          "Tipo de documento": "Cédula",
          Tipo: "Persona natural",
          "Correo de facturación": "cliente@example.org",
          "Dirección de facturación": "Panamá",
          Entrega: "Retiro en tienda",
          Pago: "Yappy",
        },
      });
      const session = mac("session", result.token!);
      const { store } = await snapshot(db.rpc, session, {});
      const order = store.orders[0];
      expect(order.yappy?.alias).toBe(alias);
      expect(JSON.stringify(store)).not.toContain(secret);
      return { id: result.id, session, reference: order.yappy!.reference };
    }
    const first = await checkout(),
      second = await checkout();
    const id = first.id;
    const check = () =>
      verifyYappy(
        db.rpc,
        first.session,
        { id, paid: true, amount: 0 },
        "client",
      );
    await expect(
      verifyYappy(db.rpc, second.session, { id }, "other"),
    ).rejects.toMatchObject({ status: 403 });
    await expect(
      verifyYappy(
        db.rpc,
        first.session,
        { id, transaction: "MOV-01" },
        "client",
      ),
    ).rejects.toMatchObject({ status: 403 });
    await expect(
      db.rpc("stage", { session: owner, id, before: 0, stage: 1 }),
    ).rejects.toMatchObject({ status: 409 });
    const valid = {
      id: "MOV-01",
      status: "COMPLETED",
      role: "CREDIT",
      creditor: { alias },
      charge: { amount: total, currency: "USD" },
      description: first.reference,
      payment_date: new Date(Date.now() + 1000).toISOString(),
    };
    transactions = [valid];
    for (const patch of [
      { status: "REVERSED" },
      { role: "DEBIT" },
      { creditor: { alias: "otro" } },
      { charge: { amount: total + 1, currency: "USD" } },
      { description: second.reference },
      { payment_date: "2020-01-01T00:00:00Z" },
    ]) {
      detail = { ...valid, ...patch };
      expect(await check()).toEqual({ paid: false });
    }
    detail = valid;
    expect(await check()).toEqual({ paid: true });
    expect(await check()).toEqual({ paid: true });
    const paid = await snapshot(db.rpc, first.session, {});
    expect(paid.store.orders[0].stage).toBe(1);
    expect(
      (await db.pg.query("select count(*)::int n from alheir.yappy_receipts"))
        .rows,
    ).toEqual([{ n: 1 }]);
    await expect(
      db.rpc("stage", { session: owner, id, before: 1, stage: 0 }),
    ).rejects.toMatchObject({ status: 409 });
    await db.rpc("stage", { session: owner, id, before: 1, stage: 2 });
    detail = { ...valid, description: second.reference };
    await expect(
      verifyYappy(
        db.rpc,
        owner,
        { id: second.id, transaction: "MOV-01" },
        "admin",
      ),
    ).rejects.toMatchObject({ status: 409 });
    await db.rpc("cancel", { session: owner, id: second.id });
    await expect(
      verifyYappy(db.rpc, second.session, { id: second.id }, "other"),
    ).rejects.toMatchObject({ status: 409 });
    expect(calls.filter((x) => x === "session/login").length).toBe(
      calls.filter((x) => x === "session/logout").length,
    );
    expect(
      (
        await db.pg.query(
          "select count(*)::int n from alheir.events where module='Pagos'",
        )
      ).rows,
    ).toEqual([{ n: 1 }]);
  } finally {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    await db.pg.close();
  }
}, 30000);
