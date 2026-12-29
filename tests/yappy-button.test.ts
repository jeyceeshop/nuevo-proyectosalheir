import { test, vi, expect } from "vitest";
import { createHmac, randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { once } from "node:events";
import { testDatabase } from "./postgres";
import { authenticate, mac } from "../server/auth";
import { place, pricing, snapshot } from "../server/commerce";
import { totals } from "../src/services/cart";
import {
  amounts,
  buttonAction,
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
