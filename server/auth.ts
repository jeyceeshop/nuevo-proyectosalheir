import {
  createHash,
  createHmac,
  randomBytes,
  randomInt,
  scrypt,
  timingSafeEqual,
} from "node:crypto";
import { z } from "zod";
import { Invalid, type Rpc } from "./db.js";
import {
  can,
  fullAccess,
  modules,
  type Staff,
  type Permission,
} from "../src/services/permissions.js";
export const emailSchema = z.string().trim().toLowerCase().max(254).email();
export const passwordSchema = z.string().min(10).max(128);
export const digest = (value: string) =>
  createHash("sha256").update(value).digest("hex");
const secret = () => {
  const s = process.env.ADMIN_SESSION_SECRET;
  if (!s || s.length < 32 || new Set(s).size < 12)
    throw new Invalid("Falta configurar el secreto de sesión.", 503);
  return s;
};
export const mac = (domain: string, value: string) =>
  createHmac("sha256", secret())
    .update(domain + "\0" + value)
    .digest("hex");
function derive(value: string, salt: string) {
  return new Promise<Buffer>((resolve, reject) =>
    scrypt(
      value,
      salt,
      64,
      { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 },
      (err, key) => (err ? reject(err) : resolve(key)),
    ),
  );
}
export async function credential(value: string) {
  const salt = randomBytes(16).toString("hex");
  return salt + ":" + (await derive(value, salt)).toString("hex");
}
export async function matches(value: string, saved?: string) {
  const [salt, key] = saved?.split(":") ?? [
    randomBytes(16).toString("hex"),
    "00".repeat(64),
  ];
  const derived = await derive(value, salt);
  return timingSafeEqual(derived, Buffer.from(key, "hex")) && !!saved;
}
export function strongPin(pin: string) {
  if (
    !/^\d{6}$/.test(pin) ||
    new Set(pin).size < 4 ||
    /(\d)\1\1|(\d\d)\2/.test(pin)
  )
    return false;
  const digits = "01234567890123456789";
  const reverse = digits.split("").reverse().join("");
  for (let i = 0; i <= 2; i++) {
    const part = pin.slice(i, i + 4);
    if (digits.includes(part) || reverse.includes(part)) return false;
  }
  return ![
    "159357",
    "147258",
    "258369",
    "753951",
    "357159",
    "951357",
    "741852",
    "369258",
    "258147",
    "085214",
    "142536",
  ].includes(pin);
}
export function generatePin() {
  let pin = "";
  do {
    pin = String(randomInt(1000000)).padStart(6, "0");
  } while (!strongPin(pin));
  return pin;
}
const pinSchema = z.string().regex(/^\d{6}$/);
async function newPin(input: Record<string, unknown>) {
  const pin = pinSchema.parse(input.pin);
  if (pin !== input.confirm) throw new Invalid("Los PIN no coinciden.");
  if (!strongPin(pin))
    throw new Invalid(
      "Evita secuencias y repeticiones. Usa al menos cuatro cifras distintas.",
    );
  return {
    lookup: mac("pin-index", pin),
    credential: await credential(mac("pin-verification", pin)),
  };
}
export async function limit(
  rpc: Rpc,
  bucket: string,
  max: number,
  scope = "shop",
) {
  const key = mac("limit", bucket);
  if (!(await rpc<boolean>("limit", { bucket: key, max, scope })))
    throw new Invalid(
      "Demasiados intentos. Inténtalo de nuevo en 15 minutos.",
      429,
    );
  return key;
}
export function requirePortal() {
  if (process.env.PORTAL_ENABLED !== "true")
    throw new Invalid("El portal está deshabilitado.", 403);
  secret();
}
export async function authenticate(
  rpc: Rpc,
  input: Record<string, unknown>,
  ip: string,
  session: string,
) {
  requirePortal();
  const bucket = await limit(rpc, "portal:" + ip, 5, "admin");
  if (input.action === "activate" || input.action === "recover") {
    const password = process.env.ADMIN_PASSWORD;
    if (
      !password ||
      password.length < 12 ||
      password === process.env.ADMIN_SESSION_SECRET
    )
      throw new Invalid("Configuración privada incompleta.", 503);
    if (
      typeof input.password !== "string" ||
      !timingSafeEqual(
        Buffer.from(digest(password)),
        Buffer.from(digest(input.password)),
      )
    )
      throw new Invalid("Datos de activación o recuperación incorrectos.", 401);
    const key = z
      .string()
      .trim()
      .regex(/^[0-9a-f]{64}$/)
      .parse(input.key);
    const name =
      input.action === "activate"
        ? z.string().trim().min(2).max(100).parse(input.name)
        : undefined;
    await rpc(input.action, {
      name,
      fingerprint: digest(key),
      ...(await newPin(input)),
    });
    return;
  }
  const pin = pinSchema.parse(input.pin);
  const lookup = mac("pin-index", pin);
  const emp = await rpc<{
    id: string;
    version: number;
    credential: string;
  } | null>("pin_lookup", { lookup });
  if (!(await matches(mac("pin-verification", pin), emp?.credential)) || !emp)
    throw new Invalid("PIN incorrecto o cuenta inactiva.", 401);
  const token = randomBytes(32).toString("hex");
  await rpc("pin_session", {
    id: emp.id,
    version: emp.version,
    lookup,
    session,
    next: mac("session", token),
    bucket,
  });
  return token;
}
export async function authorize(
  rpc: Rpc,
  session: string,
  permission: Permission | "team" | "office",
) {
  requirePortal();
  const staff = await rpc<Staff>("who", { session });
  if (
    !staff.active ||
    (permission === "team"
      ? !fullAccess(staff)
      : permission !== "office" && !can(staff, permission))
  )
    throw new Invalid("No tienes permiso para esta operación.", 403);
  return staff;
}
export async function team(
  rpc: Rpc,
  session: string,
  input: Record<string, unknown>,
) {
  const actor = await authorize(rpc, session, "team");
  const op = z
    .enum([
      "staff_create",
      "staff_pin",
      "staff_edit",
      "staff_status",
      "staff_role",
      "events",
      "generate",
    ])
    .parse(input.action);
  if (op === "events")
    return rpc("events", {
      session,
      before: z.number().int().positive().parse(input.before),
    });
  if (op === "generate") {
    for (let i = 0; i < 10; i++) {
      const pin = generatePin();
      if (
        !(await rpc("pin_lookup", {
          lookup: mac("pin-index", pin),
          unique_check: true,
        }))
      )
        return { pin };
    }
    throw new Invalid("No se pudo generar un PIN libre.");
  }
  const data: Record<string, unknown> = { session };
  if (op !== "staff_create") {
    data.id = z.uuid().parse(input.id);
    if (actor.id === data.id)
      throw new Invalid("No puedes modificar tu propia cuenta en Equipo.", 403);
    data.version = z.number().int().positive().parse(input.version);
  }
  if (op === "staff_create" || op === "staff_edit") {
    data.name = z.string().trim().min(2).max(100).parse(input.name);
    data.department = z.string().trim().min(2).max(80).parse(input.department);
    const permissions = z
      .array(z.enum(Object.keys(modules) as [Permission, ...Permission[]]))
      .max(10)
      .parse(input.permissions);
    if (permissions.includes("payments") && !permissions.includes("orders"))
      throw new Invalid("Para confirmar pagos se requiere acceso a pedidos.");
    data.permissions = [...new Set(permissions)];
  }
  if (op === "staff_role") {
    if (!actor.owner)
      throw new Invalid("Solo el propietario puede asignar este rol.", 403);
    if (actor.administrator === undefined)
      throw new Invalid("Falta aplicar la actualización 002 de Supabase.", 503);
    data.administrator = z.boolean().parse(input.administrator);
  }
  if (op === "staff_status") data.active = z.boolean().parse(input.active);
  if (op === "staff_create" || op === "staff_pin")
    Object.assign(data, await newPin(input));
  await rpc(op, data);
  return { ok: true };
}
