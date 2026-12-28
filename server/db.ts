import { createClient, type Client, type Transaction } from "@libsql/client";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import catalog from "../src/data/catalog.js";
import { settings, banners, payments, delivery } from "../src/config/shop.js";
import type { Product, ShopConfig } from "../src/types/index.js";

export type Config = ShopConfig & { coupons: Record<string, number> };
export type Db = Client | Transaction;
export const defaults: Config = {
  settings,
  banners,
  payments,
  delivery,
  coupons: {},
};
const ddl = [
  "CREATE TABLE IF NOT EXISTS shop(id INTEGER PRIMARY KEY CHECK (id=1), revision INTEGER NOT NULL, config TEXT NOT NULL)",
  "CREATE TABLE IF NOT EXISTS products(id TEXT PRIMARY KEY,sku TEXT UNIQUE NOT NULL,position INTEGER NOT NULL, data TEXT NOT NULL)",
  "CREATE TABLE IF NOT EXISTS accounts(id TEXT PRIMARY KEY,email TEXT UNIQUE NOT NULL, credential TEXT NOT NULL,profile TEXT NOT NULL,admin INTEGER NOT NULL DEFAULT 0)",
  "CREATE TABLE IF NOT EXISTS sessions(hash TEXT PRIMARY KEY,owner TEXT NOT NULL,expires INTEGER NOT NULL)",
  "CREATE INDEX IF NOT EXISTS session_owner ON sessions(owner)",
  "CREATE TABLE IF NOT EXISTS tickets(id TEXT PRIMARY KEY,owner TEXT NOT NULL,nonce TEXT UNIQUE NOT NULL,document TEXT NOT NULL)",
  "CREATE INDEX IF NOT EXISTS ticket_owner ON tickets(owner)",
  "CREATE TABLE IF NOT EXISTS inquiries(id TEXT PRIMARY KEY,owner TEXT,email TEXT NOT NULL,topic TEXT NOT NULL,body TEXT NOT NULL,created TEXT NOT NULL,closed INTEGER NOT NULL DEFAULT 0)",
  "CREATE TABLE IF NOT EXISTS history(actor TEXT NOT NULL,description TEXT NOT NULL,created TEXT NOT NULL)",
  "CREATE TABLE IF NOT EXISTS limits(bucket TEXT PRIMARY KEY,attempts INTEGER NOT NULL,expires INTEGER NOT NULL)",
];

export function productRows(products: Product[]) {
  return products.map((p, position) => ({
    sql: "INSERT INTO products(id,sku,position,data) VALUES(?,?,?,?)",
    args: [p.id, p.sku, position, JSON.stringify(p)],
  }));
}

export async function initialize(db: Client) {
  await db.batch(ddl, "write");
  await write(db, async (tx) => {
    if ((await tx.execute("SELECT id FROM shop")).rows.length) return;
    await tx.execute({
      sql: "INSERT INTO shop VALUES(1,1,?)",
      args: [JSON.stringify(defaults)],
    });
    await tx.batch(productRows(catalog));
  });
  return db;
}

let database: Promise<Client> | undefined;
export function connect() {
  if (!database) {
    const url = process.env.TURSO_DATABASE_URL,
      authToken = process.env.TURSO_AUTH_TOKEN;
    const remote = !!(url || authToken || process.env.VERCEL);
    if (remote && (!url || !authToken || !/^(libsql|https):\/\//.test(url)))
      throw Error("Configura la base de datos remota");
    const path =
      process.env.ALHEIR_TEST_DB || resolve(".private", "shop.sqlite");
    if (!remote) mkdirSync(".private", { recursive: true, mode: 0o700 });
    const client = createClient(
      remote ? { url: url!, authToken } : { url: "file:" + path },
    );
    database = initialize(client).catch((err) => {
      client.close();
      database = undefined;
      throw err;
    });
  }
  return database;
}

// SQLite admite un escritor por vez. La cola evita esperas bloqueantes en el proceso local.
let queue = Promise.resolve();
export function write<T>(
  db: Client,
  fn: (tx: Transaction) => Promise<T>,
): Promise<T> {
  const next = queue.then(async () => {
    const tx = await db.transaction("write");
    try {
      const result = await fn(tx);
      await tx.commit();
      return result;
    } finally {
      tx.close();
    }
  });
  queue = next.then(
    () => {},
    () => {},
  );
  return next;
}
export function configuration(
  row: { config: unknown; revision: unknown } | Record<string, unknown>,
) {
  return {
    revision: Number(row.revision),
    config: JSON.parse(String(row.config)) as Config,
  };
}
export async function current(db: Db) {
  return configuration(
    (await db.execute("SELECT config,revision FROM shop")).rows[0],
  );
}
export async function log(db: Db, actor: string, description: string) {
  await db.execute({
    sql: "INSERT INTO history VALUES(?,?,?)",
    args: [actor, description, new Date().toISOString()],
  });
}
