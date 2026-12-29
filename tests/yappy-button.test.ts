import { readFileSync } from "node:fs";
import { test, vi, expect } from "vitest";
import { createHmac, randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { once } from "node:events";
import { testDatabase } from "./postgres";
import { remote } from "../server/db";
import { authenticate, mac } from "../server/auth";
import { place, pricing, snapshot } from "../server/commerce";
import { totals } from "../src/services/cart";
import {
  amounts,
  buttonAction,
  centAction,
  checkButton,
  createIpnHandler,
  prepareButton,
} from "../server/yappy-button";

test("El desglose de Yappy incluye envío, descuentos e ITBMS al centavo", () => {
  const t = {
    subtotal: 12.1,
    shipping: 4.5,
    discount: 1.21,
    tax: 0.76,
    total: 16.15,
  };
  expect(amounts(t)).toEqual({
    subtotal: "16.60",
    discount: "1.21",
    taxes: "0.76",
    total: "16.15",
  });
  expect(() => amounts({ ...t, total: 0.01 })).toThrow();
});

test("Botón V2 vincula sesión, importe y un único IPN firmado con el pedido", async () => {
  const db = await testDatabase();
  const merchantId = randomUUID(),
    merchantToken = randomUUID(),
    key = randomUUID();
  const secret = Buffer.from(key + ".internal").toString("base64");
  const domain = "https://alheir.example.org";
  const server = createServer(createIpnHandler(db.rpc));
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string")
    throw Error("Sin servidor local");
  const ipn = "http://127.0.0.1:" + address.port + "/api/yappy-ipn";
  const localFetch = globalThis.fetch;
  try {
    vi.stubEnv("YAPPY_BUTTON_ENV", "sandbox")
      .stubEnv("PUBLIC_SITE_URL", domain)
      .stubEnv("YAPPY_BUTTON_SECRET", secret)
      .stubEnv("YAPPY_MERCHANT_ID", merchantId)
      .stubEnv("VERCEL_ENV", "production")
      .stubEnv("YAPPY_TEST_PHONE", "60000000");
    await expect(prepareButton(db.rpc)).rejects.toMatchObject({ status: 503 });
    vi.stubEnv("VERCEL_ENV", "preview").stubEnv("YAPPY_TEST_PHONE", "");
    await expect(prepareButton(db.rpc)).rejects.toMatchObject({ status: 503 });
    vi.stubEnv("YAPPY_TEST_PHONE", "60000000");
    const pin = await db.activate();
    const admin = mac(
      "session",
      (await authenticate(db.rpc, { action: "adminLogin", pin }, "admin", ""))!,
    );
    const { products } = await pricing(db.rpc);
    const product = products.find((p) => p.stock > 3)!;
    const lines = [
      { id: product.id, qty: 1, variant: product.variants[0] || "" },
    ];
    const prices = totals(lines, products, 10);
    const { id, token } = await place(db.rpc, "", {
      action: "order",
      nonce: randomUUID(),
      lines,
      coupon: "ALHEIR10",
      expectedTotal: prices.total,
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
    const session = mac("session", token!);
    const run = (action = "yappyStart", hash = session) =>
      buttonAction(
        db.rpc,
        hash,
        { action, id, total: 0.01, orderId: "invalid" },
        "client",
      );
    const calls: {
      url: string;
      headers: Headers;
      data: Record<string, string>;
    }[] = [];
    const epochTime = Math.floor(Date.now() / 1000);
    let fail = true;
    let widget = { transactionId: "", token: "", documentName: "" };
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      calls.push({
        url,
        headers: new Headers(init.headers),
        data: JSON.parse(String(init.body)),
      });
      if (url.endsWith("/merchant"))
        return Response.json({ body: { token: merchantToken, epochTime } });
      if (fail) return Response.json({ status: { code: "E010" } });
      widget = {
        transactionId: randomUUID(),
        token: randomUUID(),
        documentName: randomUUID(),
      };
      return Response.json({ body: { ...widget, extra: secret } });
    });
    await expect(run("yappyStart", admin)).rejects.toMatchObject({
      status: 403,
    });
    await expect(run("yappyStatus", admin)).rejects.toMatchObject({
      status: 403,
    });
    expect(calls).toHaveLength(0);
    expect(await checkButton(db.rpc)).toEqual({ environment: "sandbox" });
    expect(calls[0].url).toBe(
      "https://api-comecom-uat.yappycloud.com/payments/validate/merchant",
    );
    expect(calls[0].data).toEqual({ merchantId, urlDomain: domain });
    await expect(run()).rejects.toMatchObject({
      status: 503,
      message: expect.stringContaining("Creación de la orden · E010"),
    });
    expect(await run("yappyStatus")).toEqual({ status: "ready" });
    fail = false;
    const attempted = new Set<string>();
    for (const status of ["R", "C", "X", "E"]) {
      const before = calls.length;
      const result = await Promise.allSettled([run(), run()]);
      expect(result.filter((r) => r.status === "fulfilled")).toEqual([
        { status: "fulfilled", value: widget },
      ]);
      expect(calls).toHaveLength(before + 2);
      const order = calls.at(-1)!;
      expect(order.url).toBe(
        "https://api-comecom-uat.yappycloud.com/payments/payment-wc",
      );
      expect(order.headers.get("Authorization")).toBe(merchantToken);
      const orderId = order.data.orderId;
      expect(orderId).toMatch(/^[A-Z0-9]{15}$/);
      expect(attempted.has(orderId)).toBe(false);
      attempted.add(orderId);
      expect(order.data).toEqual({
        merchantId,
        orderId,
        domain,
        paymentDate: epochTime,
        aliasYappy: "60000000",
        ipnUrl: domain + "/api/yappy-ipn",
        ...amounts(prices),
      });
      expect(await run("yappyStatus")).toEqual({ status: "pending" });
      for (const op of ["stage", "cancel"])
        await expect(
          db.rpc(op, { session: admin, id, before: 0, stage: 1 }),
        ).rejects.toMatchObject({ status: 409 });
      function signed(state: string, site = domain) {
        const hash = createHmac("sha256", key)
          .update(orderId + state + site)
          .digest("hex");
        return (
          ipn +
          "?" +
          new URLSearchParams({ orderId, status: state, domain: site, hash })
        );
      }
      expect((await localFetch(signed("E"), { method: "POST" })).status).toBe(
        405,
      );
      expect((await localFetch(signed(status) + "&status=E")).status).toBe(400);
      expect(
        (await localFetch(signed("E", "https://example.org"))).status,
      ).toBe(403);
      expect(
        (
          await localFetch(
            signed("E").replace(/hash=.+/, "hash=" + "0".repeat(64)),
          )
        ).status,
      ).toBe(403);
      expect(await run("yappyStatus")).toEqual({ status: "pending" });
      for (let i = 0; i < 2; i++) {
        const r = await localFetch(signed(status));
        expect(r.status).toBe(200);
        expect(await r.json()).toEqual({ success: true });
      }
      expect(
        (await localFetch(signed(status === "E" ? "C" : "E"))).status,
      ).toBe(409);
      expect(await run("yappyStatus")).toEqual({ status });
      const { store } = await snapshot(db.rpc, session, {});
      expect(store.orders[0].stage).toBe(status === "E" ? 1 : 0);
      expect(store.orders[0].yappyOrderId).toBe(orderId);
      for (const value of [merchantToken, widget.token, secret, merchantId])
        expect(JSON.stringify(store)).not.toContain(value);
    }
    await expect(run()).rejects.toMatchObject({ status: 409 });
    expect(
      (await db.pg.query("select count(*)::int n from alheir.yappy_receipts"))
        .rows,
    ).toEqual([{ n: 1 }]);
    expect(
      (
        await db.pg.query(
          "select count(*)::int n from alheir.events where module='Pagos'",
        )
      ).rows,
    ).toEqual([{ n: 4 }]);
    await db.rpc("stage", { session: admin, id, before: 1, stage: 2 });
    await db.pg.exec("set role anon");
    await expect(
      db.pg.query("select public.alheir_yappy_button('button_ready','{}')"),
    ).rejects.toThrow();
    await expect(
      db.pg.query("select * from alheir.yappy_attempts"),
    ).rejects.toThrow();
  } finally {
    server.close();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    await db.pg.close();
  }
}, 30000);

test("El checkout de un centavo conserva el importe y admite corregir el celular tras E005", async () => {
  const db = await testDatabase();
  try {
    const sku = "ALH-YAPPY-01";
    // Simula una instalación anterior a la corrección de safeupdate.
    const previous = readFileSync("supabase/002_administrador.sql", "utf8")
      .replaceAll("revision=revision+1 where id=sh.id;", "revision=revision+1;")
      .replace(` || '{"scopedUpdates":true}'::jsonb`, "");
    await db.pg.exec(previous);
    const sql = ["003_yappy", "004_yappy_boton", "006_producto_prueba"]
      .map((name) => readFileSync("supabase/" + name + ".sql", "utf8"))
      .join("\n");
    vi.stubEnv("YAPPY_BUTTON_ENV", "centavo")
      .stubEnv("PUBLIC_SITE_URL", "https://alheir.example.org")
      .stubEnv("VERCEL_ENV", "production")
      .stubEnv("YAPPY_MERCHANT_ID", randomUUID())
      .stubEnv(
        "YAPPY_BUTTON_SECRET",
        Buffer.from(randomUUID() + ".test").toString("base64"),
      );
    expect((await snapshot(db.rpc, "", {})).store.centCheckout).toBe(false);
    await db.pg.exec(sql);
    await db.pg.exec(sql);
    const pin = await db.activate();
    const sessionOwner = mac(
      "session",
      (await authenticate(db.rpc, { action: "adminLogin", pin }, "owner", ""))!,
    );
    const check = () => centAction(db.rpc, sessionOwner, "centDiagnostics");
    await expect(
      centAction(db.rpc, "", "centDiagnostics"),
    ).rejects.toMatchObject({ status: 403 });
    expect(await check()).toMatchObject({ updates: false });
    const before = await pricing(db.rpc);
    const patch = readFileSync(
      "supabase/007_actualizaciones_tienda.sql",
      "utf8",
    );
    for (let n = 0; n < 2; n++) {
      const result = await db.pg.exec(patch);
      expect(result.at(-1)?.rows).toEqual([
        { actualizaciones_seguras: true, boton_disponible: true },
      ]);
    }
    expect(await check()).toEqual({
      domain: "https://alheir.example.org",
      updates: true,
      button: true,
      method: true,
      product: true,
    });
    expect(await pricing(db.rpc)).toEqual({ ...before, scopedUpdates: true });
    const { store } = await snapshot(db.rpc, "", {});
    expect(store.centCheckout).toBe(true);
    expect(store.products.filter((p) => p.id === sku)).toHaveLength(1);
    const line = { id: sku, qty: 1, variant: "" };
    const customer = {
      Nombre: "Alex",
      Apellido: "Ejemplo",
      Correo: "alex@example.com",
      Teléfono: "6123-4567",
      Documento: "8-000-0000",
      "Tipo de documento": "Cédula",
      Tipo: "Persona natural",
      "Correo de facturación": "alex@example.com",
      "Dirección de facturación": "Panamá",
      Entrega: "Sin envío",
      Pago: "Yappy",
    };
    const input = {
      action: "order",
      lines: [line],
      expectedTotal: 0.01,
      acceptedTerms: true,
      nonce: randomUUID(),
      customer,
    };
    for (const change of [
      { action: "quote" },
      { acceptedTerms: false },
      { coupon: "ALHEIR10" },
      { expectedTotal: 0.02 },
      { lines: [{ ...line, qty: 2 }] },
      { lines: [line, { ...line, id: store.products[0].id }] },
      { customer: { ...customer, Entrega: "Retiro en tienda" } },
      { customer: { ...customer, Teléfono: "12345678" } },
      { customer: { ...customer, Pago: "Pago al retirar" } },
    ])
      await expect(
        place(db.rpc, "", { ...input, ...change }),
      ).rejects.toThrow();
    vi.stubEnv("YAPPY_BUTTON_ENV", "off");
    await expect(place(db.rpc, "", input)).rejects.toThrow();
    expect(
      (await snapshot(db.rpc, "", {})).store.products.some((p) => p.id === sku),
    ).toBe(false);
    vi.stubEnv("YAPPY_BUTTON_ENV", "centavo");
    const { id, token } = await place(db.rpc, "", input);
    const session = mac("session", token!);
    const starts: Record<string, string>[] = [];
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      if (String(url).endsWith("/validate/merchant"))
        return Response.json({
          body: {
            token: randomUUID(),
            epochTime: Math.floor(Date.now() / 1000),
          },
        });
      starts.push(JSON.parse(String(init.body)));
      if (starts.length === 1)
        return Response.json({ status: { code: "E005" } }, { status: 400 });
      return Response.json({
        body: {
          token: randomUUID(),
          documentName: "test",
          transactionId: randomUUID(),
        },
      });
    });
    const start = (hash = session, payerPhone?: string) =>
      buttonAction(
        db.rpc,
        hash,
        {
          id,
          action: "yappyStart",
          total: 999,
          aliasYappy: "60000000",
          payerPhone,
        },
        "ip",
      );
    await expect(start("")).rejects.toThrow();
    await expect(start(session, "600")).rejects.toThrow();
    await expect(start()).rejects.toThrow(/E005/);
    expect(starts[0].aliasYappy).toBe("61234567");
    await start(session, "+507 6212-3456");
    await expect(start()).rejects.toThrow();
    await expect(
      place(db.rpc, session, { ...input, nonce: randomUUID() }),
    ).rejects.toThrow();
    expect(starts).toHaveLength(2);
    expect(starts[1]).toMatchObject({
      total: "0.01",
      subtotal: "0.01",
      taxes: "0.00",
      discount: "0.00",
      aliasYappy: "62123456",
      orderId: expect.stringMatching(/^[A-Z0-9]{15}$/),
    });
    const args = {
      orderId: starts[1].orderId,
      status: "E",
      environment: "production",
    };
    await db.rpc("button_ipn", args);
    await db.rpc("button_ipn", args);
    const state = (await snapshot(db.rpc, session, {})).store;
    expect(state.orders[0]).toMatchObject({ id, stage: 1, yappyStatus: "E" });
    expect(state.orders[0].customer.Teléfono).toBe(customer.Teléfono);
    expect(state.products.find((p) => p.id === sku)?.stock).toBe(9);
    expect(
      (await db.pg.query("select * from alheir.yappy_receipts")).rows,
    ).toHaveLength(1);
    expect(
      (await db.pg.query("select * from alheir.yappy_centavo")).rows,
    ).toHaveLength(0);
  } finally {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    await db.pg.close();
  }
}, 30000);

test("El error 21000 de safeupdate identifica una reserva fallida sin mostrar el SQL", async () => {
  try {
    vi.stubEnv("SUPABASE_URL", "https://db.example.org").stubEnv(
      "SUPABASE_SERVICE_ROLE_KEY",
      randomUUID(),
    );
    vi.stubGlobal("fetch", async () =>
      Response.json(
        {
          code: "21000",
          message: "UPDATE requires a WHERE clause",
          details: "Datos internos",
        },
        { status: 400 },
      ),
    );
    const result = await remote("place", {}).catch((e) => e);
    if (!(result instanceof Error))
      throw Error("Se esperaba un error de reserva");
    expect(result.message).toContain("INV-21000");
    expect(result.message).not.toContain("Datos internos");
  } finally {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  }
});
