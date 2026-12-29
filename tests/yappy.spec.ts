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
