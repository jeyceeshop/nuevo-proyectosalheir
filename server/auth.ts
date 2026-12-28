import {
  createHash,
  randomBytes,
  randomUUID,
  scrypt,
  timingSafeEqual,
} from "node:crypto";
import type { Client } from "@libsql/client";
import type { Db } from "./db.js";
import { write } from "./db.js";
import type { Fields } from "../src/types/index.js";
import { z } from "zod";

export class Invalid extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}
export const emailSchema = z.string().trim().toLowerCase().max(254).email();
export const passwordSchema = z.string().min(10).max(128);
function derive(password: string, salt: string) {
  return new Promise<Buffer>((resolve, reject) =>
    scrypt(
      password,
      salt,
      64,
      { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 },
      (err, key) => (err ? reject(err) : resolve(key)),
    ),
  );
}
export async function hashPassword(password: string) {
  const salt = randomBytes(16).toString("hex");
  return salt + ":" + (await derive(password, salt)).toString("hex");
}
export function digest(value: string) {
  return createHash("sha256").update(value).digest("hex");
}
export type Identity = { owner: string; user: Fields | null; admin: boolean };
export async function identity(db: Db, hash: string): Promise<Identity | null> {
  const row = (
    await db.execute({
      sql: "SELECT s.owner,a.profile,a.admin FROM sessions s LEFT JOIN accounts a ON a.id=s.owner WHERE hash=? AND expires>?",
      args: [hash, Date.now()],
    })
  ).rows[0];
  return row
    ? {
        owner: String(row.owner),
        user: row.profile ? JSON.parse(String(row.profile)) : null,
        admin: row.admin === 1,
      }
    : null;
}
export async function session(db: Db, owner: string, previous: string) {
  const token = randomBytes(32).toString("hex");
  await db.execute({
    sql: "DELETE FROM sessions WHERE expires<=? OR hash=?",
    args: [Date.now(), previous],
  });
  await db.execute({
    sql: "INSERT INTO sessions VALUES(?,?,?)",
    args: [digest(token), owner, Date.now() + 8 * 3600000],
  });
  return token;
}
export async function throttle(db: Client, key: string, max: number) {
  const now = Date.now();
  const [, r] = await db.batch(
    [
      { sql: "DELETE FROM limits WHERE expires<=?", args: [now] },
      {
        sql: "INSERT INTO limits VALUES(?,1,?) ON CONFLICT(bucket) DO UPDATE SET attempts=attempts+1 RETURNING attempts",
        args: [digest(key), now + 600000],
      },
    ],
    "write",
  );
  if (Number(r.rows[0].attempts) > max)
    throw new Invalid(
      "Demasiados intentos. Vuelve a probar en diez minutos.",
      429,
    );
}
export async function login(
  db: Client,
  hash: string,
  email: string,
  password: string,
  profile?: Fields,
) {
  await throttle(db, "auth:" + email, 10);
  if (profile) {
    const id = randomUUID(),
      credential = await hashPassword(password);
    return write(db, async (tx) => {
      const r = await tx.execute({
        sql: "INSERT OR IGNORE INTO accounts(id,email,profile,credential) VALUES(?,?,?,?)",
        args: [id, email, JSON.stringify(profile), credential],
      });
      if (!r.rowsAffected)
        throw new Invalid(
          "No pudimos crear la cuenta. Comprueba tus datos o inicia sesión.",
        );
      return session(tx, id, hash);
    });
  }
  const row = (
    await db.execute({
      sql: "SELECT id,credential FROM accounts WHERE email=?",
      args: [email],
    })
  ).rows[0];
  const [salt, saved] = String(row?.credential || "missing:").split(":");
  const key = await derive(password, salt);
  if (!row || !timingSafeEqual(key, Buffer.from(saved, "hex")))
    throw new Invalid("Correo o contraseña incorrectos.", 401);
  return write(db, async (tx) => {
    const check = await tx.execute({
      sql: "SELECT id FROM accounts WHERE id=? AND credential=?",
      args: [row.id, row.credential],
    });
    if (!check.rows.length) throw new Invalid("Inicia sesión de nuevo.", 401);
    return session(tx, String(row.id), hash);
  });
}
