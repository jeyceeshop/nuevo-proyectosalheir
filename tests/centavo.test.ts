import { test, expect, vi } from "vitest";
import { randomBytes, randomUUID, createHmac } from "node:crypto";
import { createServer } from "node:http";
import { once } from "node:events";
import { testDatabase } from "./postgres";
import { authenticate, mac } from "../server/auth";
import {
  centAction,
  createIpnHandler,
  buttonEnvironment,
} from "../server/yappy-button";

test("El propietario puede liquidar un único centavo sin afectar pedidos o inventario", async () => {
  const { rpc, pg, activate } = await testDatabase();
  const key = randomUUID(),
    domain = "https://alheir.example.org";
  const server = createServer(createIpnHandler(rpc));
  const localFetch = globalThis.fetch;
  try {
    vi.stubEnv("YAPPY_BUTTON_ENV", "centavo")
      .stubEnv("YAPPY_MERCHANT_ID", randomUUID())
      .stubEnv(
        "YAPPY_BUTTON_SECRET",
        Buffer.from(key + ".test").toString("base64"),
      )
      .stubEnv("PUBLIC_SITE_URL", domain)
      .stubEnv("VERCEL_ENV", "production");
    expect(buttonEnvironment()).toBeNull();
    const pin = await activate();
    const login = async () =>
      mac(
        "session",
        (await authenticate(rpc, { action: "adminLogin", pin }, "owner", ""))!,
      );
    const session = await login();
    const scoped = randomBytes(32).toString("hex");
    const current = () => centAction(rpc, scoped, "centStatus");
    const start = () =>
      centAction(rpc, scoped, "centStart", undefined, "60000000");
    const before = await rpc("pricing", {});
    let merchantFailure = true;
    let epochTime: number | undefined;
    const requests: { url: string; body: Record<string, string> }[] = [];
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      requests.push({ url, body: JSON.parse(String(init.body)) });
      if (merchantFailure)
        return Response.json(
          {
            status: { code: "E011", description: "domain " + key },
            body: null,
          },
          { status: 400 },
        );
      return Response.json({
        body: url.endsWith("/merchant")
          ? { token: randomUUID(), epochTime }
          : {
              transactionId: 1735555000000,
              documentName: "local",
              token: randomUUID(),
            },
      });
    });
    const validate = () => centAction(rpc, session, "centValidate");
    const error = await validate().catch((err) => err);
    if (!(error instanceof Error))
      throw Error("Se esperaba el rechazo de Yappy");
    expect(error.message).toContain(
      "Validación del comercio · E011 · HTTP 400",
    );
    expect(error.message).toContain("Revisar domain");
    expect(error.message).not.toContain(key);
    merchantFailure = false;
    expect(await validate()).toEqual({
      domain,
      serverTime: expect.any(Number),
      unit: null,
      offset: null,
    });
    for (const unit of ["segundos", "milisegundos"]) {
      const now = Date.now() - 60000;
      epochTime = unit === "segundos" ? Math.floor(now / 1000) : now;
      const check = await validate();
      expect(check).toEqual({
        domain,
        serverTime: expect.any(Number),
        unit,
        offset: expect.any(Number),
      });
      expect((check as { offset: number }).offset).toBeLessThanOrEqual(-60);
      expect((check as { offset: number }).offset).toBeGreaterThan(-65);
    }
    epochTime = undefined;
    expect(requests).toHaveLength(4);
    expect(requests.every((r) => r.url.endsWith("/validate/merchant"))).toBe(
      true,
    );
    expect(await centAction(rpc, session, "centOwner")).toMatchObject({
      status: "none",
    });
    requests.length = 0;
    await expect(
      centAction(rpc, session, "centStart", undefined, "60000000"),
    ).rejects.toMatchObject({
      status: 403,
    });
    expect(await centAction(rpc, session, "centOpen", scoped)).toBe(true);
    await expect(rpc("who", { session })).rejects.toMatchObject({
      status: 403,
    });
    await expect(rpc("who", { session: scoped })).rejects.toMatchObject({
      status: 403,
    });
    const { orderId } = (await current()) as { orderId: string };
    expect(orderId).toMatch(/^[0-9A-Z]{14}$/);
    expect(requests).toHaveLength(0);
    await expect(
      centAction(rpc, scoped, "centStart", undefined, "+50760000000"),
    ).rejects.toThrow("ocho dígitos");
    expect(await current()).toMatchObject({ status: "ready" });
    expect(requests).toHaveLength(0);
    const results = await Promise.allSettled([start(), start()]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(results.find((r) => r.status === "fulfilled")).toMatchObject({
      value: { transactionId: "1735555000000" },
    });
    expect(requests).toHaveLength(2);
    expect(requests[1].url).toBe(
      "https://apipagosbg.bgeneral.cloud/payments/payment-wc",
    );
    expect(requests[1].body).toMatchObject({
      orderId,
      domain,
      total: "0.01",
      subtotal: "0.01",
      discount: "0.00",
      taxes: "0.00",
      ipnUrl: domain + "/api/yappy-ipn",
    });
    expect(requests[1].body.aliasYappy).toBe("60000000");
    const owner = await login();
    const reopen = () =>
      centAction(rpc, owner, "centOpen", randomBytes(32).toString("hex"));
    await expect(reopen()).rejects.toMatchObject({ status: 409 });
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const address = server.address();
    if (!address || typeof address === "string")
      throw Error("Sin servidor local");
    const ipn = "http://127.0.0.1:" + address.port + "/api/yappy-ipn?";
    const notify = (status: string, secret = key) =>
      localFetch(
        ipn +
          new URLSearchParams({
            orderId,
            status,
            domain,
            hash: createHmac("sha256", secret)
              .update(orderId + status + domain)
              .digest("hex"),
          }),
      );
    expect((await notify("E", randomUUID())).status).toBe(403);
    expect(await current()).toEqual({ orderId, status: "pending" });
    expect((await notify("E")).status).toBe(200);
    expect((await notify("E")).status).toBe(200);
    expect((await notify("C")).status).toBe(409);
    expect(await centAction(rpc, owner, "centOwner")).toEqual({
      orderId,
      status: "E",
    });
    await expect(reopen()).rejects.toMatchObject({ status: 409 });
    expect(await rpc("pricing", {})).toEqual(before);
    expect(
      (await pg.query("select count(*)::int n from alheir.tickets")).rows,
    ).toEqual([{ n: 0 }]);
    expect(
      (
        await pg.query(
          "select count(*)::int n from alheir.yappy_centavo where amount=0.01 and status='E'",
        )
      ).rows,
    ).toEqual([{ n: 1 }]);
    await pg.exec("set role anon");
    await expect(
      pg.query("select public.alheir_centavo('cent_owner','{}')"),
    ).rejects.toThrow();
    await expect(
      pg.query("select * from alheir.yappy_centavo"),
    ).rejects.toThrow();
  } finally {
    server.close();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    await pg.close();
  }
}, 30000);
