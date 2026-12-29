import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { databaseError, type Rpc, initialize, defaults } from "../server/db.js";
import { generatePin, authenticate } from "../server/auth.js";
export async function testDatabase() {
  const pg = new PGlite();
  await pg.exec(
    "create role anon; create role authenticated; create role service_role;",
  );
  await pg.exec(readFileSync("supabase/001_alheir.sql", "utf8"));
  await pg.exec(readFileSync("supabase/002_administrador.sql", "utf8"));
  await pg.exec(readFileSync("supabase/003_yappy.sql", "utf8"));
  await pg.exec(readFileSync("supabase/004_yappy_boton.sql", "utf8"));
  await pg.exec(readFileSync("supabase/005_yappy_centavo.sql", "utf8"));
  const rpc: Rpc = async <T>(op: string, p: Record<string, unknown>) => {
    try {
      return await pg.transaction(async (tx) => {
        await tx.exec("set local role service_role");
        return (
          await tx.query<{ result: T }>(
            op.startsWith("cent_")
              ? "select public.alheir_centavo($1,$2::jsonb) as result"
              : op.startsWith("button_")
                ? "select public.alheir_yappy_button($1,$2::jsonb) as result"
                : op.startsWith("yappy_")
                  ? "select public.alheir_yappy($1,$2::jsonb) as result"
                  : "select public.alheir_rpc($1,$2::jsonb) as result",
            [op, JSON.stringify(p)],
          )
        ).rows[0].result;
      });
    } catch (error) {
      const code = (error as { code: string }).code;
      if (databaseError(code).status === 503)
        console.error(op, code, (error as Error).message);
      throw databaseError(code);
    }
  };
  process.env.ADMIN_SESSION_SECRET = randomBytes(32).toString("hex");
  process.env.ADMIN_PASSWORD = randomBytes(20).toString("hex");
  process.env.PORTAL_ENABLED = "true";
  delete process.env.VERCEL;
  await initialize(rpc, {
    ...defaults,
    coupons: { ALHEIR10: 10, BIENVENIDO5: 5 },
  });
  async function issue(op: "activate" | "recover") {
    return (
      await pg.query<{ key: string }>("select alheir.issue_key($1) as key", [
        op,
      ])
    ).rows[0].key;
  }
  async function activate(pin = generatePin()) {
    const key = await issue("activate");
    await authenticate(
      rpc,
      {
        action: "activate",
        pin,
        confirm: pin,
        password: process.env.ADMIN_PASSWORD,
        key,
        name: "Responsable de prueba",
      },
      "setup",
      "",
    );
    return pin;
  }
  return { rpc, pg, issue, activate };
}
