import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";
import { randomUUID } from "node:crypto";
import { connect, write } from "./db.js";
import { hashPassword, passwordSchema, emailSchema } from "./auth.js";
async function credentials() {
  let { ADMIN_EMAIL, ADMIN_PASSWORD } = process.env;
  if (process.stdin.isTTY && (!ADMIN_EMAIL || !ADMIN_PASSWORD)) {
    let hide = false;
    const output = new Writable({
      write(chunk, _encoding, done) {
        if (!hide) process.stdout.write(chunk);
        done();
      },
    });
    const input = createInterface({
      input: process.stdin,
      output,
      terminal: true,
      historySize: 0,
    });
    try {
      ADMIN_EMAIL ||= await input.question("Correo de administración > ");
      if (!ADMIN_PASSWORD) {
        hide = true;
        process.stdout.write("Contraseña de 14 a 128 caracteres (oculta) > ");
        ADMIN_PASSWORD = await input.question("");
        process.stdout.write("\nRepite la contraseña > ");
        if (ADMIN_PASSWORD !== (await input.question("")))
          throw Error("Las contraseñas no coinciden.");
      }
    } finally {
      input.close();
      if (hide) process.stdout.write("\n");
    }
  }
  return { ADMIN_EMAIL, ADMIN_PASSWORD };
}
async function provision() {
  const { ADMIN_EMAIL, ADMIN_PASSWORD } = await credentials();
  const email = emailSchema.safeParse(ADMIN_EMAIL);
  const password = passwordSchema.min(14).safeParse(ADMIN_PASSWORD);
  if (!email.success || !password.success)
    throw Error(
      "Indica ADMIN_EMAIL y ADMIN_PASSWORD (14 a 128 caracteres) en un entorno privado.",
    );
  const db = await connect();
  try {
    const credential = await hashPassword(password.data);
    await write(db, async (tx) => {
      const existing = (
        await tx.execute({
          sql: "SELECT id,admin FROM accounts WHERE email=?",
          args: [email.data],
        })
      ).rows[0];
      if (existing) {
        if (!existing.admin || !process.argv.includes("--rotate"))
          throw Error(
            "Correo en uso. Usa --rotate solo para renovar un administrador existente.",
          );
        await tx.execute({
          sql: "UPDATE accounts SET credential=? WHERE id=?",
          args: [credential, existing.id],
        });
        await tx.execute({
          sql: "DELETE FROM sessions WHERE owner=?",
          args: [existing.id],
        });
      } else {
        if (process.argv.includes("--rotate"))
          throw Error("No existe ese administrador.");
        await tx.execute({
          sql: "INSERT INTO accounts VALUES(?,?,?,?,1)",
          args: [
            randomUUID(),
            email.data,
            credential,
            JSON.stringify({
              Correo: email.data,
              Nombre: "Administración",
              Apellido: "Alheir",
            }),
          ],
        });
      }
    });
    console.log("Acceso administrativo configurado.");
  } finally {
    db.close();
  }
}
provision().catch((err) => {
  console.error(err.message);
  process.exitCode = 1;
});
