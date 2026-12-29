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
  await expect(page).toHaveURL(new RegExp("checkout[?]pedido=" + id));
  await expect(card.locator("btn-yappy")).toHaveAttribute("theme", "darkBlue");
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

test("un error inmediato del botón mantiene el pago privado pendiente hasta el estado firmado", async ({
  page,
}) => {
  let starts = 0;
  let status = "ready";
  await page.route("https://bt-cdn.yappy.cloud/**", (route) =>
    route.fulfill({
      contentType: "application/javascript",
      headers: { "Access-Control-Allow-Origin": "*" },
      body: `customElements.define("btn-yappy", class extends HTMLElement {
      connectedCallback(){this.innerHTML="<button>Pagar con Yappy</button>";this.onclick=()=>this.dispatchEvent(new Event("eventClick"));}
      eventPayment(){this.dispatchEvent(new CustomEvent("eventError",{detail:"Transacción expirada"}));}
    });`,
    }),
  );
  await page.route("**/api/shop", (route) => {
    const { action } = route.request().postDataJSON();
    if (action === "centStart") {
      starts++;
      status = "pending";
      return route.fulfill({
        json: { token: "local", documentName: "local", transactionId: "local" },
      });
    }
    expect(action).toBe("centStatus");
    return route.fulfill({ json: { status, orderId: "T1234567890123" } });
  });
  await page.goto("/admin/yappy");
  await page.getByLabel("Celular de Yappy").fill("60000000");
  await page.getByRole("button", { name: "Pagar con Yappy" }).click();
  await expect(page.getByRole("status")).toContainText("informó un error");
  await expect(page.getByText(/no la apruebes/)).toBeVisible();
  await expect(page.getByText("La solicitud de pago expiró.")).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("status")).toContainText("Esperando");
  await expect(page.locator("btn-yappy")).toHaveCount(0);
  status = "X";
  await page.getByRole("button", { name: "Consultar estado" }).click();
  await expect(page.getByRole("status")).toContainText(
    "La solicitud de pago expiró",
  );
  expect(starts).toBe(1);
});

test("el producto de un centavo permite pagar desde el checkout sin entrar al panel", async ({
  page,
}) => {
  const id = "PA-" + randomBytes(10).toString("hex").toUpperCase();
  const sku = "ALH-YAPPY-01";
  let failReservation = true,
    paid = false;
  let orders = 0,
    starts = 0;
  await page.route("https://bt-cdn.yappy.cloud/**", (route) =>
    route.fulfill({
      contentType: "application/javascript",
      headers: { "Access-Control-Allow-Origin": "*" },
      body: `customElements.define("btn-yappy",class extends HTMLElement{
      connectedCallback(){this.innerHTML='<button type="button">Pagar con Yappy</button>';this.onclick=()=>{this.dispatchEvent(new Event("eventClick"));this.dispatchEvent(new Event("eventClick"))}}
      eventPayment(){this.dispatchEvent(new Event("eventSuccess"))}
    })`,
    }),
  );
  await page.route("**/api/shop", async (route) => {
    const data = route.request().postDataJSON();
    if (data.action === "order") {
      expect(data).toMatchObject({
        acceptedTerms: true,
        expectedTotal: 0.01,
        coupon: "",
        customer: { Entrega: "Sin envío", Pago: "Yappy", Teléfono: "60000000" },
        lines: [{ id: sku, qty: 1, variant: "" }],
      });
      if (failReservation)
        return route.fulfill({
          status: 503,
          json: { error: "No se pudo reservar el inventario. INV-21000." },
        });
      orders++;
      return route.fulfill({ json: { id } });
    }
    if (data.action === "yappyStart") {
      expect(data).toEqual({
        action: "yappyStart",
        id,
        payerPhone: starts ? "61234567" : "60000000",
      });
      starts++;
      if (starts === 1)
        return route.fulfill({
          status: 503,
          json: { error: "E005. Yappy no reconoce ese celular." },
        });
      return route.fulfill({
        json: { token: "local", documentName: "local", transactionId: "local" },
      });
    }
    if (data.action === "yappyStatus") {
      expect(data.id).toBe(id);
      return route.fulfill({
        json: { status: paid ? "E" : starts === 1 ? "ready" : "pending" },
      });
    }
    const response = await route.fetch();
    const result = await response.json();
    const store = result.store;
    store.centCheckout = true;
    const name = "Producto de prueba";
    store.products.push({
      ...store.products[0],
      id: sku,
      sku,
      name,
      price: 0.01,
      stock: 10,
      old: undefined,
      images: ["/img/centavo.svg"],
      variants: [],
    });
    if (orders)
      store.orders = [
        {
          id,
          date: "Hoy",
          customer: { Nombre: "Alex", Pago: "Yappy", Entrega: "Sin envío" },
          items: [{ id: sku, name, qty: 1, price: 0.01, variant: "" }],
          stage: paid ? 1 : 0,
          totals: {
            subtotal: 0.01,
            total: 0.01,
            discount: 0,
            shipping: 0,
            tax: 0,
            taxRate: 7,
          },
          yappy: {
            mode: "button",
            environment: "production",
            reference: "A12345678901234",
          },
          yappyStatus: paid ? "E" : "pending",
        },
      ];
    await route.fulfill({ response, json: result });
  });
  await page.goto("/catalogo?q=ALH-YAPPY-01");
  await page
    .getByRole("link", { name: "Comprar ahora", exact: true })
    .first()
    .click();
  await expect(page).toHaveURL(/checkout\/centavo$/);
  await expect(page.locator(".centLine")).toContainText("Producto de prueba");
  await expect(page.locator(".purchaseTotal")).toContainText("$0.01");
  const pay = page.getByRole("button", { name: "Pagar con Yappy" });
  await expect(pay).toBeVisible();
  for (const width of [1440, 320, 390]) {
    await page.setViewportSize({ width, height: 844 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(width);
    if (width !== 320)
      await page.screenshot({
        fullPage: true,
        path: "test-results/centavo" + width + ".png",
      });
  }
  await pay.click();
  await expect(page.locator(".yappyPayment [role=status]")).toContainText(
    "ocho dígitos",
  );
  expect(orders).toBe(0);
  for (const [name, value] of Object.entries({
    Nombre: "Alex",
    Apellido: "Ejemplo",
    Correo: "alex@example.com",
    Teléfono: "60000000",
    Documento: "8-000-0000",
    "Dirección de facturación": "Calle Demo",
  }))
    await page.getByLabel(name, { exact: true }).fill(value);
  const payer = page.getByLabel("Celular de Yappy");
  await expect(payer).toHaveValue("60000000");
  await pay.click();
  await expect(page.locator(".yappyPayment [role=status]")).toContainText(
    "Revisa tus datos",
  );
  expect(orders).toBe(0);
  await page.getByRole("checkbox", { name: /He leído/ }).check();
  await pay.click();
  await expect(page.locator(".yappyPayment [role=status]")).toContainText(
    "INV-21000",
  );
  await expect(page.getByText(/Revisa tus datos/)).toHaveCount(0);
  expect(starts).toBe(0);
  failReservation = false;
  await pay.click();
  await expect(page.locator(".yappyPayment [role=status]")).toContainText(
    "E005",
  );
  await expect(page).toHaveURL(new RegExp("centavo[?]pedido=" + id));
  await expect(payer).toBeEnabled();
  await expect(page.locator(".stages")).toHaveCount(0);
  await payer.fill("+507 6123-4567");
  await expect(page.getByLabel("Teléfono", { exact: true })).toHaveValue(
    "60000000",
  );
  await pay.click();
  await expect(page.locator(".yappyPayment [role=status]")).toContainText(
    "Consultando",
  );
  await expect(page).toHaveURL(new RegExp("centavo[?]pedido=" + id));
  await page.reload();
  await expect(page).toHaveURL(new RegExp("centavo[?]pedido=" + id));
  await expect(page.locator(".yappyPayment [role=status]")).toContainText(
    "Esperando",
  );
  await expect(pay).toHaveCount(0);
  await expect(page.locator(".stages")).toHaveCount(0);
  paid = true;
  await page.getByRole("button", { name: "Consultar estado" }).click();
  await expect(page).toHaveURL(new RegExp("confirmacion/" + id));
  await expect(page.getByText(/Pago verificado por Yappy/)).toBeVisible();
  await expect(page.locator(".stages .done")).toHaveCount(2);
  expect(orders).toBe(1);
  expect(starts).toBe(2);
});

test("el propietario revisa el checkout y la hora de Yappy aunque el cobro anterior siga pendiente", async ({
  page,
}) => {
  const actions: string[] = [];
  const domain = "https://alheir.example.org";
  await page.route("**/api/shop", async (route) => {
    const { action } = route.request().postDataJSON();
    if (action === "load") {
      const response = await route.fetch();
      const json = await response.json();
      if (json.office) json.office.centavo = true;
      return route.fulfill({ response, json });
    }
    if (
      action.startsWith("cent") ||
      action === "order" ||
      action === "yappyStart"
    ) {
      actions.push(action);
      if (action === "centOwner")
        return route.fulfill({
          json: { status: "pending", orderId: "A1234567890123" },
        });
      if (action === "centDiagnostics")
        return route.fulfill({
          json: {
            domain,
            updates: false,
            product: true,
            method: true,
            button: true,
          },
        });
      if (action === "centValidate")
        return route.fulfill({
          json: {
            domain,
            unit: "milisegundos",
            serverTime: Date.now(),
            offset: -75,
          },
        });
      return route.abort();
    }
    return route.continue();
  });
  await page.goto("/admin");
  await page
    .getByLabel("PIN de administración", { exact: true })
    .fill(process.env.PLAYWRIGHT_PIN!);
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await page
    .getByRole("button", { name: "Configuración", exact: true })
    .click();
  await expect(page.getByText(/A1234567890123/)).toBeVisible();
  await page
    .getByRole("button", { name: "Revisar configuración del checkout" })
    .click();
  await expect(
    page.getByText(/Aplica 007_actualizaciones_tienda/),
  ).toBeVisible();
  await page.getByRole("button", { name: "Validar comercio y hora" }).click();
  await expect(page.getByText(/milisegundos.*-75 s/)).toBeVisible();
  await expect(
    page.getByRole("button", { name: /Continuar al pago/ }),
  ).toHaveCount(0);
  expect(actions).toEqual(["centOwner", "centDiagnostics", "centValidate"]);
});

test("Yappy en el carrito normal cobra desde el formulario y permite reintentar tras una expiración", async ({
  page,
}) => {
  const id = "PA-" + randomBytes(10).toString("hex").toUpperCase();
  const actions: string[] = [];
  let status = "pending";
  await page.route("https://bt-cdn.yappy.cloud/**", (route) =>
    route.fulfill({
      contentType: "application/javascript",
      headers: { "Access-Control-Allow-Origin": "*" },
      body: `customElements.define("btn-yappy", class extends HTMLElement{
      connectedCallback(){this.innerHTML='<button type="button">Pagar con Yappy</button>';this.onclick=()=>this.dispatchEvent(new Event("eventClick"))}
      eventPayment(){this.dispatchEvent(new Event("eventSuccess"))}
    })`,
    }),
  );
  await page.route("**/api/shop", async (route) => {
    const data = route.request().postDataJSON();
    if (data.action === "load") {
      const response = await route.fetch();
      const json = await response.json();
      json.store.yappyButton = "production";
      return route.fulfill({ response, json });
    }
    if (data.action === "yappyStatus")
      return route.fulfill({ json: { status } });
    actions.push(data.action);
    if (data.action === "order") {
      expect(data.expectedTotal).toBeGreaterThan(1);
      expect(data.customer.Pago).toBe("Yappy");
      return route.fulfill({ json: { id } });
    }
    expect(data).toEqual({ action: "yappyStart", id, payerPhone: "61234567" });
    return route.fulfill({
      json: { token: "local", documentName: "local", transactionId: "local" },
    });
  });
  await page.goto("/catalogo?sub=Laptops");
  await page
    .locator(".card")
    .getByRole("button", { name: "Agregar", exact: true })
    .first()
    .click();
  await page.getByText("Ver carrito completo").click();
  await page.locator("main a").filter({ hasText: "Finalizar compra" }).click();
  await page.getByRole("radio", { name: "Transferencia bancaria" }).check();
  await expect(page.getByText("Confirmar pedido")).toBeVisible();
  await page.getByRole("radio", { name: "Yappy" }).check();
  await expect(page.getByText("Confirmar pedido")).toHaveCount(0);
  for (const [name, value] of Object.entries({
    Nombre: "Alex",
    Apellido: "Ejemplo",
    Correo: "alex@example.com",
    Teléfono: "61234567",
    Documento: "8-000-0000",
    "Dirección de facturación": "Calle Demo",
  }))
    await page.getByLabel(name, { exact: true }).fill(value);
  const total = await page.locator(".purchaseTotal").innerText();
  await page.getByRole("checkbox", { name: /He leído/ }).check();
  const pay = page.getByRole("button", { name: "Pagar con Yappy" });
  await pay.click();
  await expect(page).toHaveURL(new RegExp("checkout[?]pedido=" + id));
  await expect(page.locator(".purchaseTotal")).toHaveText(total);
  await expect(page.locator(".stages")).toHaveCount(0);
  status = "X";
  await page.getByRole("button", { name: "Consultar estado" }).click();
  await expect(page.getByText(/solicitud de pago expiró/)).toBeVisible();
  status = "pending";
  await pay.click();
  await expect(
    page.getByRole("button", { name: "Consultar estado" }),
  ).toBeVisible();
  expect(actions).toEqual(["order", "yappyStart", "yappyStart"]);
});
