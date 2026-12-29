import { test, expect, type Page } from "@playwright/test";
import { pages } from "../src/data/content";
import { categories } from "../src/data/catalog";
const errors: string[] = [];
test.beforeEach(({ page }) => {
  errors.length = 0;
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
});
test.afterEach(() => expect(errors).toEqual([]));
async function load(p: Page, url: string) {
  await p.goto(url);
  await p.locator("main h1").first().waitFor();
}
async function staff(p: Page) {
  await load(p, "/admin");
  const pin = p.getByLabel("PIN de administración", { exact: true });
  if (await pin.count()) {
    await expect(p.locator("form input")).toHaveCount(1);
    await expect(pin).toHaveAttribute("maxlength", "6");
    await expect(pin).toHaveAttribute("inputmode", "numeric");
    await pin.fill(process.env.PLAYWRIGHT_PIN!);
    await p.getByRole("button", { name: "Entrar", exact: true }).click();
  }
  await p.getByRole("heading", { name: "Resumen", exact: true }).waitFor();
}
async function shot(p: Page, name: string) {
  await p.evaluate(() => document.fonts.ready);
  await p.screenshot({
    path: "test-results/" + name + ".png",
    animations: "disabled",
  });
}
test("navegación y tamaños", async ({ page: p }) => {
  for (const url of [
    ...Object.keys(pages),
    "cuenta",
    "marcas",
    "empresas",
    "blog",
    "ofertas",
    "seguimiento",
    "carrito",
    "favoritos",
    "comparar",
    "admin",
    ...Array.from({ length: 4 }, (_, i) => "blog/" + i),
    ...categories.map((c) => "catalogo?cat=" + c),
    "no-existe",
  ]) {
    await load(p, "/" + url);
    expect(
      (await p.locator("main h1").first().innerText()).includes("404"),
    ).toBe(url === "no-existe");
  }
  for (const width of [320, 375, 390, 430, 768, 1024, 1280, 1440, 1920]) {
    await p.setViewportSize({ width, height: 900 });
    await load(p, "/");
    for (const n of [1, 2, 3, 4, 5]) {
      await p.getByLabel("Campaña " + n, { exact: true }).click();
      await p
        .locator(".scene picture img")
        .evaluate((el) => (el as HTMLImageElement).decode());
    }
    expect(
      await p.evaluate(() => document.documentElement.scrollWidth),
      String(width),
    ).toBe(width);
  }
});
for (const width of [390, 1440])
  test("compra " + width, async ({ page: p }) => {
    await p.setViewportSize({ width, height: width === 390 ? 844 : 960 });
    await load(p, "/");
    await shot(p, "inicio" + width);
    const q = p.getByLabel("Buscar productos");
    await q.fill("lapto hp");
    await expect(p.locator(".suggest img").first()).toBeVisible();
    await q.press("Enter");
    await p
      .locator("aside .filters, dialog .filters")
      .first()
      .waitFor({ state: "attached" });
    if (width === 390)
      await p.getByRole("button", { name: "Filtros", exact: true }).click();
    const filters = p.locator(".filters:visible");
    await filters
      .locator("label")
      .filter({ hasText: "Precio hasta" })
      .locator("input")
      .fill("800");
    if (width === 390)
      await p.getByRole("button", { name: /Ver .* resultados/ }).click();
    await expect(p).toHaveURL(/hasta=800/);
    await p.goto("/catalogo?sub=Laptops");
    await p.locator(".card").first().waitFor();
    await shot(p, "catalogo" + width);
    const card = p.locator(".card").first();
    await card.getByTitle("Favoritos").click();
    await card.getByTitle("Comparar").click();
    await p.reload();
    await card.locator(".name").click();
    await p.locator(".detail").waitFor();
    await shot(p, "producto" + width);
    await p.getByRole("button", { name: "Agregar al carrito" }).first().click();
    await p.getByText("Ver carrito completo").click();
    await p.locator("main .line").waitFor();
    await p.locator("dialog").waitFor({ state: "hidden" });
    await p.getByTitle("Eliminar").waitFor();
    await p.getByPlaceholder("Cupón").fill("ALHEIR10");
    await expect(p.getByPlaceholder("Cupón")).toHaveValue("ALHEIR10");
    await p.getByText("Aplicar", { exact: true }).click();
    await expect(p.getByText(/Quitar cupón/)).toBeVisible();
    await p.reload();
    await p.getByText(/Quitar cupón/).waitFor();
    await shot(p, "carrito" + width);
    await p.locator("main a").filter({ hasText: "Finalizar compra" }).click();
    await p.getByLabel("Nombre", { exact: true }).waitFor();
    await expect(
      p.getByRole("button", { name: "Continuar", exact: true }),
    ).toHaveCount(0);
    await expect(p.getByRole("radio", { name: "Yappy" })).toBeChecked();
    await expect(p.locator(".purchaseTotal")).toContainText("$654.83");
    await expect(p.locator(".purchaseDiscount")).toContainText("ALHEIR10");
    await expect(p.locator(".purchaseSummary")).toContainText("ITBMS (7 %)");
    await expect(p.locator(".purchaseSummary")).toContainText("$42.84");
    expect(await p.evaluate(() => document.documentElement.scrollWidth)).toBe(
      width,
    );
    if (width === 390) {
      for (const size of [320, 390, 430, 768, 900, 390]) {
        await p.setViewportSize({ width: size, height: 844 });
        expect(
          await p.evaluate(() => document.documentElement.scrollWidth),
        ).toBe(size);
        const item = p.locator(".purchaseItem");
        await expect(item.locator("img")).toBeVisible();
        const controls = await item.locator(".qty").boundingBox(),
          price = await item.locator("b").boundingBox();
        expect(controls!.x + controls!.width).toBeLessThanOrEqual(price!.x);
      }
    }
    await p.screenshot({
      fullPage: true,
      path: "test-results/checkout" + width + ".png",
    });
    await p.getByRole("button", { name: "Aumentar", exact: true }).click();
    await expect(p.locator(".purchaseTotal")).not.toContainText("$654.83");
    await p.getByRole("button", { name: "Reducir", exact: true }).click();
    await expect(p.locator(".purchaseTotal")).toContainText("$654.83");
    for (const [name, value] of Object.entries({
      Nombre: "Alex",
      Apellido: "Ejemplo",
      Correo: "alex@example.com",
      Teléfono: "60000000",
      Documento: "8-000-0000",
    }))
      await p.getByLabel(name, { exact: true }).fill(value);
    await p.getByLabel("Dirección de facturación").fill("Calle Demo");
    await p.getByLabel("Notas del pedido").fill("Llamar al llegar");
    if (width === 1440) {
      await p.getByRole("radio", { name: "Pago al retirar" }).check();
      await p.getByRole("radio", { name: /Entrega a domicilio/ }).check();
      await expect(
        p.getByRole("radio", { name: "Pago al retirar" }),
      ).toHaveCount(0);
      await expect(p.getByRole("radio", { name: "Yappy" })).toBeChecked();
      await expect(p.locator(".purchaseTotal")).toContainText("$659.83");
      await p.getByLabel("Enviar a una dirección diferente").check();
      await p.getByLabel("Correo de facturación").fill("factura@example.com");
      for (const [name, value] of Object.entries({
        Provincia: "Panamá",
        Distrito: "Panamá",
        Corregimiento: "Bella Vista",
      }))
        await p.locator('[name="' + name + '"]').selectOption(value);
      await p.getByLabel("Dirección", { exact: true }).fill("Demo 123");
      await p.getByLabel("Calle", { exact: true }).fill("Demo");
    }
    const terms = p.getByRole("checkbox", { name: /He leído y acepto/ });
    await p.getByText("Confirmar pedido").click();
    await expect(terms).toBeFocused();
    await terms.check();
    const order = p.waitForRequest(
      (r) =>
        r.url().endsWith("/api/shop") && r.postDataJSON().action === "order",
    );
    await p.getByText("Confirmar pedido").click();
    expect((await order).postDataJSON().customer).toMatchObject({
      "Notas del pedido": "Llamar al llegar",
      "Correo de facturación":
        width === 1440 ? "factura@example.com" : "alex@example.com",
      Pago: "Yappy",
    });
    await expect(p.getByText("Confirmación de pedido").last()).toBeVisible();
    await expect(p.getByText("ITBMS (7 %)")).toContainText("$42.84");
    await expect(
      p.getByText(width === 1440 ? "$659.83" : "$654.83"),
    ).toBeVisible();
    const download = p.waitForEvent("download");
    await p.getByText("Descargar resumen PDF").click();
    expect((await download).suggestedFilename()).toMatch(/pdf$/);
    await load(p, "/favoritos");
    await expect(p.locator(".card")).toHaveCount(1);
    await load(p, "/comparar");
    await expect(p.locator("table")).toBeVisible();
    await staff(p);
    await p
      .locator("aside")
      .getByRole("button", { name: "Pedidos", exact: true })
      .click();
    const ticket = p.locator("main details").first();
    await ticket.locator("summary").click();
    p.once("dialog", (d) => d.accept());
    if (width === 1440) {
      await ticket.locator("button.cancelOrder").click();
      await expect(ticket.locator("summary")).toContainText("Cancelado");
    } else {
      await ticket.locator("select").selectOption("1");
      await expect(ticket.locator("summary")).toContainText("Pago confirmado");
    }
    await p
      .locator("aside")
      .getByRole("button", { name: "Resumen", exact: true })
      .click();
    await expect(p.locator(".stat").first()).toContainText("$654.83");
    await p.getByRole("status").waitFor({ state: "hidden" });
    await shot(p, "admin" + width);
  });
test("administración y cotizaciones", async ({ page: p }) => {
  await staff(p);
  await p.getByRole("button", { name: "Productos", exact: true }).click();
  await p.getByText("Editar", { exact: true }).first().click();
  await p.getByLabel("Precio", { exact: true }).fill("520");
  await p.getByText("Guardar producto").click();
  await p.locator("dialog").waitFor({ state: "hidden" });
  await p.getByText("Marketing", { exact: true }).click();
  const title = await p.getByLabel("Título").first().inputValue();
  await p.getByLabel("Título").first().fill("Campaña de prueba");
  await p.getByText("Guardar cambios").click();
  await expect(p.getByRole("status")).toHaveText("Cambios guardados");
  await load(p, "/");
  await expect(p.locator("h1")).toHaveText("Campaña de prueba");
  await load(p, "/producto/ALH-1001");
  await expect(p.locator(".detail .price")).toContainText("520.00");
  await p.getByText("Solicitar cotización").click();
  await p.locator(".line").waitFor();
  const fields = p.locator("main form input");
  for (const [i, v] of [
    "Alex",
    "Demo",
    "alex@example.com",
    "60000000",
    "Demo SA",
    "123456",
    "00",
    "Oficina",
  ].entries())
    await fields.nth(i).fill(v);
  await p.getByText("Guardar cotización").click();
  await expect(p.getByText("Descargar resumen PDF")).toBeVisible();
  await staff(p);
  await p.getByText("Marketing", { exact: true }).click();
  await p.getByLabel("Título").first().fill(title);
  await p.getByText("Guardar cambios").click();
  await expect(p.getByRole("status")).toHaveText("Cambios guardados");
  await p.getByRole("button", { name: "Productos", exact: true }).click();
  await p.getByText("Editar", { exact: true }).first().click();
  await p.getByLabel("Precio", { exact: true }).fill("679.99");
  await p.getByText("Guardar producto").click();
  await p.locator("dialog").waitFor({ state: "hidden" });
});
test("imágenes, menú y contenido inferior", async ({ page: p }) => {
  await load(p, "/");
  await p.getByRole("button", { name: "Todas las categorías" }).focus();
  await p.keyboard.press("Enter");
  await expect(p.locator(".mega")).toBeVisible();
  await p.keyboard.press("Escape");
  await expect(p.locator(".mega")).toHaveCount(0);
  await p.evaluate(() => window.scrollBy(0, 650));
  await p.getByText("Ofertas destacadas").waitFor();
  await p.getByRole("button", { name: "Gaming", exact: true }).click();
  await expect(p.locator(".tabs button[aria-pressed=true]")).toHaveText(
    "Gaming",
  );
  await p.evaluate(async () => {
    const sources = new Set([...document.images].map((el) => el.src));
    for (let i = 0; i <= 64; i++)
      sources.add("/img/" + i + (i === 64 ? ".svg" : ".webp"));
    await Promise.all(
      Array.from(sources, (src) => {
        const i = new Image();
        i.src = src;
        return i.decode();
      }),
    );
  });
  await p.evaluate(async () => {
    window.scrollTo(0, 0);
    await Promise.all(
      [...document.images].map((el) => {
        el.loading = "eager";
        return el.decode();
      }),
    );
  });
  await p.locator("header:not(.compact)").waitFor();
  await p.screenshot({
    path: "test-results/portada-completa.png",
    fullPage: true,
  });
});
test("inventario, CSV, cupón y cierre de sesión", async ({ page: p }) => {
  await staff(p);
  await p.getByRole("button", { name: "Productos", exact: true }).click();
  const csv = p.waitForEvent("download");
  await p.getByText("Exportar CSV").click();
  const file = await (await csv).path();
  await p.locator("input[type=file]").setInputFiles(file);
  await expect(p.getByRole("status")).toHaveText("Catálogo actualizado");
  await p.getByRole("button", { name: "Productos", exact: true }).click();
  await p.getByPlaceholder("Buscar producto o SKU").fill("ALH-1001");
  await p.getByText("Editar", { exact: true }).first().click();
  await p.getByLabel("Precio", { exact: true }).fill("679.99");
  await p.getByText("Guardar producto").click();
  await p.locator("dialog").waitFor({ state: "hidden" });
  await load(p, "/producto/ALH-1001");
  await p.getByRole("button", { name: "Agregar al carrito" }).first().click();
  const d = p.locator("dialog");
  await d.getByLabel("Aumentar").click();
  await d.getByPlaceholder("Cupón").fill("BIENVENIDO5");
  await d.getByText("Aplicar").click();
  await expect(d.getByText("ITBMS (7 %)")).toContainText("$90.44");
  await expect(d.getByText("$1,382.42")).toBeVisible();
  await staff(p);
  await p.getByText("Cerrar sesión").click();
  await expect(
    p.getByLabel("PIN de administración", { exact: true }),
  ).toBeVisible();
  await load(p, "/carrito");
  await expect(p.getByText("Tu carrito está vacío")).toBeVisible();
});

test("crear, duplicar y eliminar en administración", async ({ page: p }) => {
  await staff(p);
  await p.getByRole("button", { name: "Productos", exact: true }).click();
  await p.getByText("Crear producto").click();
  const d = p.locator("dialog");
  await d.getByLabel("Nombre", { exact: true }).fill("Monitor de ensayo");
  await d.getByLabel("Marca", { exact: true }).fill("Demo");
  await d.getByLabel("Precio", { exact: true }).fill("129.50");
  await d.getByLabel("Descripción").fill("Pantalla de prueba");
  await d
    .getByRole("combobox", { name: "Subcategoría", exact: true })
    .selectOption("Monitores");
  await d.getByText("Guardar producto").click();
  await d.waitFor({ state: "hidden" });
  await p.getByText("Duplicar").first().click();
  await d.getByText("Guardar producto").click();
  await d.waitFor({ state: "hidden" });
  await p.reload();
  await p.getByRole("button", { name: "Productos", exact: true }).click();
  await expect(
    p.getByText("Monitor de ensayo (copia)", { exact: false }),
  ).toBeVisible();
  p.once("dialog", (d) => d.accept());
  await p.getByText("Eliminar").first().click();
  await expect(
    p.getByText("Monitor de ensayo (copia)", { exact: false }),
  ).toHaveCount(0);
  await load(p, "/catalogo?q=ensayo");
  await expect(p.locator(".card")).toHaveCount(1);
});
test("anchos de las páginas internas", async ({ page: p }) => {
  for (const url of [
    "/catalogo",
    "/producto/ALH-1001",
    "/empresas",
    "/cuenta",
    "/admin",
  ]) {
    await load(p, url);
    for (const width of [320, 375, 390, 430, 768, 1024, 1280, 1440, 1920]) {
      await p.setViewportSize({ width, height: 900 });
      expect
        .soft(
          await p.evaluate(() => document.documentElement.scrollWidth),
          url + " " + width,
        )
        .toBe(width);
    }
  }
});

test("Nosotros muestra la trayectoria, el equipo y los accesos a la tienda", async ({
  page: p,
}) => {
  await load(p, "/");
  await p.locator("footer").getByRole("link", { name: "Nosotros" }).click();
  await expect(
    p.getByRole("heading", { name: "¿Quiénes somos?" }),
  ).toBeVisible();
  const about = p.locator("main article");
  await expect(about.getByRole("listitem")).toHaveCount(8);
  for (const title of ["Misión", "Visión", "Erika Castillo", "Julian Cueto"]) {
    await expect(about.getByRole("heading", { name: title })).toBeVisible();
  }
  await expect(about.locator('a[href="/catalogo"]')).toHaveCount(4);
  for (const width of [1440, 1024, 768, 390, 320]) {
    await p.setViewportSize({ width, height: 900 });
    await about.locator("img").evaluateAll((els) =>
      Promise.all(
        els.map((el) => {
          const img = el as HTMLImageElement;
          img.loading = "eager";
          return img.decode();
        }),
      ),
    );
    await p.evaluate(() => document.fonts.ready);
    expect(await p.evaluate(() => document.documentElement.scrollWidth)).toBe(
      width,
    );
    if ([390, 1440].includes(width))
      await p.screenshot({
        path: "test-results/nosotros" + width + ".png",
        style: ".bottom { position: static !important; }",
        fullPage: true,
      });
  }
  await about.getByRole("link", { name: "Contáctanos" }).click();
  await expect(p).toHaveURL(/\/contacto$/);
  await p.goBack();
  await about.getByRole("link", { name: "Explorar tienda" }).last().click();
  await expect(p).toHaveURL(/\/catalogo$/);
});

test("Nosotros está en el menú principal y al abrir el menú móvil", async ({
  page,
}) => {
  await load(page, "/");
  await page.locator("nav").getByRole("link", { name: "Nosotros" }).click();
  await expect(page).toHaveURL(/\/nosotros$/);
  await page.setViewportSize({ width: 390, height: 844 });
  await load(page, "/");
  await page.getByTitle("Menú", { exact: true }).click();
  const link = page.getByRole("dialog").getByRole("link", { name: "Nosotros" });
  await expect(link).toBeInViewport();
  await link.click();
  await expect(page).toHaveURL(/\/nosotros$/);
  await expect(page.getByRole("dialog")).toHaveCount(0);
});
test("un cliente solicita ayuda y el equipo resuelve su consulta desde el móvil", async ({
  page: p,
  browser,
}) => {
  await load(p, "/cuenta");
  await p.getByRole("button", { name: "Crear una cuenta" }).click();
  const form = p.locator(".accessCard form");
  for (const [k, v] of Object.entries({
    Nombre: "Julia",
    Apellido: "García",
    Correo: "julia@example.test",
    Teléfono: "65553322",
    Contraseña: "Clave de prueba 1221",
  }))
    await form.getByLabel(k, { exact: true }).fill(v);
  await form.getByRole("button", { name: "Crear cuenta" }).click();
  await expect(p.locator("h1")).toHaveText("Hola, Julia");
  await p.getByRole("button", { name: "Soporte", exact: true }).click();
  await p.getByLabel("Asunto", { exact: true }).fill("Garantía");
  await p.getByLabel("Mensaje", { exact: true }).fill("Consulta de accesorios");
  await p.getByRole("button", { name: "Guardar", exact: true }).click();
  await expect(p.getByText("Datos guardados correctamente.")).toBeVisible();
  const operator = await browser.newPage({
    viewport: { width: 390, height: 850 },
  });
  await staff(operator);
  await operator.getByRole("button", { name: "Menú", exact: true }).click();
  await operator
    .getByRole("button", { name: "Consultas", exact: true })
    .click();
  await expect(operator.getByText(/Consulta de accesorios/)).toBeVisible();
  await operator
    .getByRole("button", { name: "Marcar resuelta" })
    .first()
    .click();
  await expect(
    operator.getByRole("button", { name: "Reabrir" }).first(),
  ).toBeVisible();
  await operator.close();
  await load(p, "/cuenta");
  await p.getByRole("button", { name: "Notificaciones" }).click();
  await expect(p.getByText("Soporte · Resuelta")).toBeVisible();
});

test("PIN del panel y conexión de la base en Configuración", async ({
  page: p,
}) => {
  await p.setViewportSize({ width: 390, height: 844 });
  await load(p, "/admin");
  const input = p.getByLabel("PIN de administración", { exact: true });
  const submit = p.getByRole("button", { name: "Entrar", exact: true });
  await expect(p.locator("input")).toHaveCount(1);
  await expect(input).toHaveAttribute("type", "password");
  await shot(p, "pin390");
  await input.fill("4a8b");
  await expect(input).toHaveValue("48");
  await expect(submit).toBeDisabled();
  await input.fill(process.env.PLAYWRIGHT_PIN!);
  await submit.click();
  await p.getByRole("button", { name: "Menú", exact: true }).click();
  await p.getByRole("button", { name: "Configuración", exact: true }).click();
  await expect(p.getByText("Supabase · Conectada")).toBeVisible();
  await p.reload();
  await expect(
    p.getByRole("heading", { name: "Resumen", exact: true }),
  ).toBeVisible();
  await p.setViewportSize({ width: 1440, height: 900 });
  await p.getByRole("button", { name: "Cerrar sesión", exact: true }).click();
  await expect(input).toBeVisible();
  await shot(p, "pin1440");
});
test("el propietario crea un PIN y el empleado ve solo sus módulos", async ({
  page: p,
  browser,
}) => {
  await staff(p);
  await p.getByRole("button", { name: "Equipo", exact: true }).click();
  await p.getByRole("button", { name: "Añadir empleado" }).click();
  const d = p.locator("dialog");
  await d.getByLabel("Nombre completo").fill("Operación de prueba");
  await d.getByLabel("Cargo o departamento").fill("Atención");
  await d.getByRole("button", { name: "Generar PIN" }).click();
  const first = d.getByLabel("Nuevo PIN", { exact: true });
  await expect(first).toHaveValue(/^\d{6}$/);
  const pin = await first.inputValue();
  await d.getByLabel("Confirmar PIN", { exact: true }).fill(pin);
  await d.getByLabel("Consultas, soporte y solicitudes").check();
  await d.getByRole("button", { name: "Crear empleado" }).click();
  await expect(d).not.toBeVisible();
  await expect(
    p.getByText("Operación de prueba", { exact: true }).first(),
  ).toBeVisible();
  await p.getByRole("status").waitFor({ state: "hidden" });
  await shot(p, "equipo");
  const employee = await browser.newPage();
  await load(employee, "/admin");
  const entry = employee.getByLabel("PIN de administración", { exact: true });
  await entry.fill(pin);
  await employee
    .getByRole("button", { name: "Mostrar PIN de administración" })
    .click();
  await expect(entry).toHaveAttribute("type", "text");
  await employee
    .getByRole("button", { name: "Ocultar PIN de administración" })
    .click();
  await expect(entry).toHaveAttribute("type", "password");
  await employee.getByRole("button", { name: "Entrar" }).click();
  await expect(employee.locator("aside").getByText("Consultas")).toBeVisible();
  await expect(employee.locator("aside").getByText("Equipo")).toHaveCount(0);
  await expect(employee.locator("aside").getByText("Pedidos")).toHaveCount(0);
  await p.getByRole("button", { name: "Asignar administrador" }).click();
  await d.getByRole("button", { name: "Confirmar asignación" }).click();
  await expect(d).not.toBeVisible();
  await expect(p.getByText("Administrador · Acceso completo")).toBeVisible();
  await employee.reload();
  await entry.fill(pin);
  await employee.getByRole("button", { name: "Entrar", exact: true }).click();
  await expect(
    employee.getByText("Pagos confirmados", { exact: true }),
  ).toBeVisible();
  await employee.locator("aside").getByText("Equipo").click();
  await expect(employee.getByText("Historial de actividad")).toBeVisible();
  await expect(
    employee.getByRole("button", { name: "Añadir empleado" }),
  ).toBeVisible();
  await expect(
    employee.getByRole("button", {
      name: /asignar administrador|retirar rol|renovar PIN/i,
    }),
  ).toHaveCount(0);
  await p.setViewportSize({ width: 390, height: 844 });
  await p.getByRole("button", { name: "Retirar rol de administrador" }).click();
  await d.getByRole("button", { name: "Confirmar retiro" }).click();
  await expect(d).not.toBeVisible();
  await expect(
    p.getByRole("button", { name: "Asignar administrador" }),
  ).toBeVisible();
  await employee.reload();
  await expect(entry).toBeVisible();
  await p.setViewportSize({ width: 1440, height: 900 });
  p.once("dialog", (dialog) => dialog.accept());
  await p.getByRole("button", { name: "Desactivar", exact: true }).click();
  await expect(
    p.getByRole("button", { name: "Activar", exact: true }),
  ).toBeVisible();
  await employee.reload();
  await expect(entry).toBeVisible();
  await employee.close();
});
