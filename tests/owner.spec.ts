import { test, expect } from "@playwright/test";
import { createServer } from "node:http";
import sirv from "sirv";
import { testDatabase } from "./postgres";
import { createHandler } from "../server/handler";
import { generatePin } from "../server/auth";

test("activación y recuperación del propietario con una base vacía", async ({
  page,
}) => {
  const db = await testDatabase();
  const api = createHandler(db.rpc);
  const assets = sirv("dist", { single: true });
  const server = createServer((req, res) => {
    if (req.url === "/api/shop") void api(req, res);
    else assets(req, res);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string")
    throw Error("Puerto no disponible");
  const origin = "http://127.0.0.1:" + address.port;
  process.env.PUBLIC_SITE_URL = origin;
  try {
    let pin = generatePin();
    for (const mode of ["activate", "recover"] as const) {
      if (mode === "recover") {
        let changed = generatePin();
        while (changed === pin) changed = generatePin();
        pin = changed;
      }
      const key = await db.issue(mode);
      await page.goto(origin + "/admin");
      await page
        .getByRole("button", { name: "Acceso del propietario" })
        .click();
      const dialog = page.locator("dialog");
      if (mode === "recover")
        await dialog.getByRole("button", { name: "Recuperación" }).click();
      else
        await dialog
          .getByLabel("Nombre completo")
          .fill("Propietario de prueba");
      await dialog
        .getByLabel("Contraseña privada")
        .fill(process.env.ADMIN_PASSWORD!);
      await dialog.getByLabel("Clave de un solo uso").fill(key);
      await dialog.getByLabel("Nuevo PIN", { exact: true }).fill(pin);
      await dialog.getByLabel("Confirmar PIN", { exact: true }).fill(pin);
      await dialog.locator("form button.btn").click();
      await expect(page.getByText(/PIN guardado/)).toBeVisible();
      await page.getByLabel("PIN de administración", { exact: true }).fill(pin);
      await page.getByRole("button", { name: "Entrar", exact: true }).click();
      await expect(
        page.getByRole("button", { name: "Equipo", exact: true }),
      ).toBeVisible();
      expect(
        await page.evaluate(() => JSON.stringify(localStorage)),
      ).not.toContain(pin);
      const cookie = (await page.context().cookies()).find(
        (c) => c.name === "__Host-alheir",
      );
      expect(cookie).toMatchObject({
        httpOnly: true,
        secure: true,
        sameSite: "Strict",
      });
      await page
        .getByRole("button", { name: "Cerrar sesión", exact: true })
        .click();
      await expect(
        page.getByRole("button", { name: "Entrar", exact: true }),
      ).toBeVisible();
    }
    expect(
      (await db.pg.query("select id from alheir.staff where owner")).rows
        .length,
    ).toBe(1);
    expect(
      (await db.pg.query("select purpose from alheir.activation")).rows.length,
    ).toBe(0);
  } finally {
    server.close();
    await db.pg.close();
  }
});
