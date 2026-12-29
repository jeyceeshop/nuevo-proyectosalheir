import { test, expect } from "@playwright/test";
import { randomBytes } from "node:crypto";
test("comprador móvil copia la referencia, verifica y consulta el resultado de Yappy", async ({
  page,
}) => {
  const id = "PA-" + randomBytes(10).toString("hex").toUpperCase();
  const reference = "ALH" + randomBytes(6).toString("hex").toUpperCase();
  let checks = 0;
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route("**/api/shop", async (route) => {
    const request = route.request().postDataJSON();
    if (request.action === "yappyVerify") {
      expect(request).toEqual({ action: "yappyVerify", id });
      await route.fulfill({ json: { paid: ++checks === 2 } });
      return;
    }
    const response = await route.fetch();
    const result = await response.json();
    result.store.yappyEnabled = true;
    result.store.orders = [
      {
        id,
        date: "Hoy",
        customer: {
          Nombre: "Prueba",
          Pago: "Yappy",
          Entrega: "Retiro en tienda",
        },
        items: [],
        stage: checks === 2 ? 1 : 0,
        totals: {
          subtotal: 10,
          discount: 0,
          shipping: 0,
          tax: 0.7,
          taxRate: 7,
          total: 10.7,
        },
        yappy: { alias: "comercio-local", reference },
      },
    ];
    await route.fulfill({ response, json: result });
  });
  await page.goto("/confirmacion/" + id);
  const card = page.getByRole("region", { name: "Pago con Yappy" });
  await expect(card.getByText(reference)).toBeVisible();
  await page.context().grantPermissions(["clipboard-write", "clipboard-read"]);
  await card
    .getByRole("button", { name: "Copiar Referencia del pedido" })
    .click();
  await expect(card.getByText("Copiado")).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
    reference,
  );
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    390,
  );
  const verify = card.getByRole("button", { name: "Ya pagué, verificar pago" });
  await verify.click();
  await expect(card.getByRole("status")).toContainText("No repitas el pago");
  await verify.click();
  await expect(page.getByText(/Pago verificado por Yappy/)).toBeVisible();
  await expect(verify).not.toBeVisible();
});

test("el botón móvil espera el IPN incluso tras eventSuccess y una recarga", async ({
  page,
}) => {
  const id = "PA-" + randomBytes(10).toString("hex").toUpperCase();
  const reference = randomBytes(8).toString("hex").slice(0, 15).toUpperCase();
  const widget = {
    token: randomBytes(16).toString("hex"),
    transactionId: "test",
    documentName: "test",
  };
  let starts = 0,
    paid = false,
    polls = 0;
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route(
    "https://bt-cdn-uat.yappycloud.com/v1/cdn/web-component-btn-yappy.js",
    (route) =>
      route.fulfill({
        contentType: "application/javascript",
        headers: { "Access-Control-Allow-Origin": "*" },
        body: `customElements.define("btn-yappy",class extends HTMLElement{
      connectedCallback(){
        this.innerHTML="<button>Pagar con Yappy</button>";
        this.onclick=()=>{ this.dispatchEvent(new Event("eventClick"));this.dispatchEvent(new Event("eventClick")); };
        this.dispatchEvent(new CustomEvent("isYappyOnline",{detail:true}));
      }
      eventPayment(data){
        if(data.token===${JSON.stringify(widget.token)} && data.transactionId==="test" && data.documentName==="test"){
          this.dispatchEvent(new Event("eventSuccess"));
        }
      }
    })`,
      }),
  );
  await page.route("**/api/shop", async (route) => {
    const request = route.request().postDataJSON();
    if (request.action === "yappyStart") {
      expect(request).toEqual({ action: "yappyStart", id });
      starts++;
      return route.fulfill({ json: widget });
    }
    if (request.action === "yappyStatus") {
      polls++;
      return route.fulfill({ json: { status: paid ? "E" : "pending" } });
    }
    const response = await route.fetch();
    const result = await response.json();
    result.store.yappyButton = "sandbox";
    result.store.orders = [
      {
        id,
        date: "Hoy",
        customer: {
          Nombre: "Prueba",
          Pago: "Yappy",
          Entrega: "Retiro en tienda",
        },
        items: [],
        stage: paid ? 1 : 0,
        totals: {
          subtotal: 10,
          discount: 0,
          shipping: 0,
          tax: 0.7,
          taxRate: 7,
          total: 10.7,
        },
        yappy: { mode: "button", environment: "sandbox", reference },
        yappyStatus: paid ? "E" : starts ? "pending" : undefined,
      },
    ];
    await route.fulfill({ response, json: result });
  });
  await page.goto("/confirmacion/" + id);
  const card = page.getByRole("region", { name: "Pago con Yappy" });
  await expect(card.locator("btn-yappy")).toHaveAttribute("theme", "blue");
  await expect(card.locator("btn-yappy")).toHaveAttribute("rounded", "true");
  await card.getByRole("button", { name: "Pagar con Yappy" }).click();
  await expect(card.getByRole("status")).toContainText(
    "Consultando el resultado",
  );
  await expect.poll(() => polls).toBeGreaterThan(0);
  expect(starts).toBe(1);
  await expect(page.getByText(/Pago verificado por Yappy/)).toHaveCount(0);
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain(
    widget.token,
  );
  await page.reload();
  await expect(card.getByRole("status")).toContainText(
    "Esperando confirmación",
  );
  await expect(card.locator("btn-yappy")).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    390,
  );
  paid = true;
  await expect(page.getByText(/Pago verificado por Yappy/)).toBeVisible({
    timeout: 12000,
  });
  expect(starts).toBe(1);
});

test("la página privada solo carga el componente con sesión de pago y espera el IPN", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  let active = false,
    status = "ready",
    starts = 0,
    scripts = 0;
  await page.route("https://bt-cdn.yappy.cloud/**", (route) => {
    scripts++;
    return route.fulfill({
      contentType: "application/javascript",
      headers: { "Access-Control-Allow-Origin": "*" },
      body: `customElements.define("btn-yappy",class extends HTMLElement{
        connectedCallback(){this.innerHTML="<button>Pagar con Yappy</button>";this.onclick=()=>this.dispatchEvent(new Event("eventClick"));}
        eventPayment(){this.dispatchEvent(new Event("eventSuccess"));}
      })`,
    });
  });
  await page.route("**/api/shop", (route) => {
    const data = route.request().postDataJSON();
    if (!active)
      return route.fulfill({ status: 403, json: { error: "Sin sesión" } });
    if (data.action === "centStart") {
      expect(data).toEqual({ action: "centStart", aliasYappy: "60000000" });
      starts++;
      status = "pending";
      return route.fulfill({
        json: { token: "local", documentName: "local", transactionId: "local" },
      });
    }
    expect(data.action).toBe("centStatus");
    return route.fulfill({ json: { status, orderId: "T1234567890123" } });
  });
  await page.goto("/admin/yappy");
  await expect(page.getByRole("alert")).toContainText("sesión de pago");
  expect(scripts).toBe(0);
  active = true;
  await page.reload();
  await expect(page.getByText("B/.0.01", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Pagar con Yappy" }).click();
  await expect(page.getByRole("status")).toContainText("ocho dígitos");
  await page.getByLabel("Celular de Yappy").fill("60000000");
  await page.getByRole("button", { name: "Pagar con Yappy" }).click();
  await expect(page.getByRole("status")).toContainText("Consultando");
  await page.reload();
  await expect(page.getByRole("status")).toContainText("Esperando");
  status = "E";
  await expect(page.getByRole("status")).toContainText("Pago verificado", {
    timeout: 12000,
  });
  expect(starts).toBe(1);
  expect(scripts).toBe(1);
});

test("el cobro privado conserva el código de Yappy al pasar a aborted", async ({
  page,
}) => {
  let attempts = 0;
  await page.route("https://bt-cdn.yappy.cloud/**", (route) =>
    route.fulfill({
      contentType: "application/javascript",
      headers: { "Access-Control-Allow-Origin": "*" },
      body: `customElements.define("btn-yappy", class extends HTMLElement {
      connectedCallback(){this.innerHTML="<button>Pagar con Yappy</button>";this.onclick=()=>this.dispatchEvent(new Event("eventClick"));}
    });`,
    }),
  );
  await page.route("**/api/shop", (route) => {
    const data = route.request().postDataJSON();
    if (data.action === "centStart") {
      attempts++;
      return route.fulfill({
        status: 503,
        json: {
          error:
            "Creación de la orden · E010. Yappy rechazó el desglose del importe.",
        },
      });
    }
    return route.fulfill({
      json: {
        orderId: "T1234567890123",
        status: attempts ? "aborted" : "ready",
      },
    });
  });
  await page.goto("/admin/yappy");
  await page.getByRole("button", { name: "Pagar con Yappy" }).click();
  await expect(page.getByRole("status")).toContainText("ocho dígitos");
  await page.getByLabel("Celular de Yappy").fill("60000000");
  await page.getByRole("button", { name: "Pagar con Yappy" }).click();
  await expect(page.locator("btn-yappy")).toHaveCount(0);
  await expect(page.getByRole("status")).toContainText(
    "Creación de la orden · E010",
  );
  expect(attempts).toBe(1);
});
