// Servidor de Playwright. Sin credenciales de producción, con una base nueva en cada ejecución.
import { preview } from "vite";
import { randomUUID } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { connect, defaults } from "./db.js";
import { hashPassword } from "./auth.js";
import handler from "../api/shop.js";
delete process.env.VERCEL;
delete process.env.TURSO_DATABASE_URL;
delete process.env.TURSO_AUTH_TOKEN;
process.env.ALHEIR_TEST_DB = join(
  mkdtempSync(join(tmpdir(), "alheir-e2e-")),
  "test.sqlite",
);
defaults.coupons = { ALHEIR10: 10, BIENVENIDO5: 5 };
const db = await connect();
const email = "operador@example.test";
if (!process.env.PLAYWRIGHT_PASSWORD)
  throw Error("Falta la clave efímera de la prueba.");
await db.execute({
  sql: "INSERT INTO accounts VALUES(?,?,?,?,1)",
  args: [
    randomUUID(),
    email,
    await hashPassword(process.env.PLAYWRIGHT_PASSWORD),
    JSON.stringify({ Correo: email, Nombre: "Operador", Apellido: "Prueba" }),
  ],
});
await preview({
  configFile: false,
  envDir: false,
  preview: { host: "127.0.0.1", strictPort: true, port: 5194, cors: false },
  plugins: [
    {
      name: "api-tests",
      configurePreviewServer({ middlewares }) {
        middlewares.use("/api/shop", handler);
      },
    },
  ],
});
