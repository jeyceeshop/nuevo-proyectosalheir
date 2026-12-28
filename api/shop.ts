import type { IncomingMessage, ServerResponse } from "node:http";
import { z } from "zod";
import { connect, current } from "../server/db.js";
import {
  digest,
  identity,
  Invalid,
  login,
  throttle,
  emailSchema,
  passwordSchema,
} from "../server/auth.js";
import {
  fields,
  manage,
  message,
  percent,
  place,
  profileFields,
  snapshot,
  type Input,
} from "../server/commerce.js";
import { contact } from "../src/services/fields.js";
import type { Ticket } from "../src/types/index.js";

async function body(req: IncomingMessage & { body?: unknown }) {
  let raw = req.body;
  if (raw === undefined) {
    const chunks: Buffer[] = [];
    let count = 0;
    for await (const chunk of req) {
      count += chunk.length;
      if (count > 3000000)
        throw new Invalid("La solicitud es demasiado grande.", 413);
      chunks.push(chunk);
    }
    raw = Buffer.concat(chunks).toString("utf8");
  }
  if (typeof raw === "string" || Buffer.isBuffer(raw)) {
    try {
      raw = JSON.parse(String(raw));
    } catch {
      throw new Invalid("Formato incorrecto.");
    }
  }
  return z.record(z.string(), z.unknown()).parse(raw);
}
export default async function handler(
  req: IncomingMessage,
  res: ServerResponse,
) {
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  const send = (value: unknown, status = 200) => {
    res.statusCode = status;
    res.end(JSON.stringify(value));
  };
  try {
    if (req.method !== "POST") throw new Invalid("Utiliza POST.", 405);
    if (
      req.headers["x-alheir"] !== "1" ||
      !req.headers["content-type"]?.startsWith("application/json") ||
      (req.headers["sec-fetch-site"] &&
        !["same-origin", "none"].includes(req.headers["sec-fetch-site"])) ||
      (req.headers.origin &&
        new URL(req.headers.origin).host !== req.headers.host)
    )
      throw new Invalid("Origen no permitido.", 403);
    const input: Input = await body(req);
    const db = await connect();
    const cookie = req.headers.cookie?.match(
      /(?:^|;\s*)alheir=([a-f0-9]{64})(?:;|$)/,
    )?.[1];
    const hash = digest(cookie || "");
    const who = cookie ? await identity(db, hash) : null;
    const setSession = (token: string) => {
      const secure =
        process.env.VERCEL ||
        req.headers.origin?.startsWith("https:") ||
        req.headers["x-forwarded-proto"] === "https";
      res.setHeader(
        "Set-Cookie",
        "alheir=" +
          token +
          "; Path=/; HttpOnly; SameSite=Lax; Max-Age=" +
          (token ? 28800 : 0) +
          (secure ? "; Secure" : ""),
      );
    };
    const ip = process.env.VERCEL
      ? String(
          req.headers["x-vercel-forwarded-for"] ||
            req.headers["x-forwarded-for"] ||
            "",
        ).split(",")[0]
      : req.socket.remoteAddress;
    switch (input.action) {
      case "load":
        return send(await snapshot(db, who, input));
      case "login":
      case "register": {
        await throttle(db, "login:" + ip, 35);
        const profile =
          input.action === "register"
            ? fields(input.profile, contact)
            : undefined;
        const email = emailSchema.parse(profile?.Correo ?? input.email);
        const token = await login(
          db,
          hash,
          email,
          passwordSchema.parse(input.password),
          profile,
        );
        setSession(token);
        break;
      }
      case "logout":
        await db.execute({
          sql: "DELETE FROM sessions WHERE hash=?",
          args: [hash],
        });
        setSession("");
        break;
      case "profile": {
        if (!who?.user) throw new Invalid("Inicia sesión.", 401);
        const profile = fields(
          input.profile,
          ["Nombre", "Apellido"],
          profileFields.filter(
            (k) => !["Correo", "Nombre", "Apellido"].includes(k),
          ),
        );
        profile.Correo = who.user.Correo;
        await db.execute({
          sql: "UPDATE accounts SET profile=? WHERE id=?",
          args: [JSON.stringify(profile), who.owner],
        });
        break;
      }
      case "order":
      case "quote": {
        await throttle(db, "document:" + ip, 35);
        const { id, token } = await place(db, who, hash, input);
        if (token) setSession(token);
        return send({ id });
      }
      case "track": {
        await throttle(db, "track:" + ip, 40);
        const email = emailSchema.parse(input.email),
          id = z.string().trim().max(60).parse(input.id).toUpperCase();
        const r = (
          await db.execute({
            sql: "SELECT document FROM tickets WHERE id=?",
            args: [id],
          })
        ).rows[0];
        const doc: Ticket | undefined = r
          ? JSON.parse(String(r.document))
          : undefined;
        if (!doc || !id.startsWith("PA-") || doc.customer.Correo !== email)
          throw new Invalid("Revisa el número de pedido y el correo.", 404);
        return send({
          id,
          stage: doc.stage,
          cancelled: doc.cancelled,
          date: doc.date,
        });
      }
      case "coupon": {
        await throttle(db, "coupon:" + ip, 60);
        const { config } = await current(db);
        return send({ percent: percent(config.coupons, input.code) });
      }
      case "message":
        await throttle(db, "contact:" + ip, 20);
        await message(db, who, input);
        break;
      default:
        if (!who?.admin)
          throw new Invalid("Se requiere una sesión de administración.", 403);
        await manage(db, who, input);
    }
    send({ ok: true });
  } catch (error) {
    if (error instanceof Invalid)
      return send({ error: error.message }, error.status);
    if (error instanceof z.ZodError)
      return send(
        {
          error:
            "Revisa los datos de " + error.issues[0].path.join(" / ") + ". ",
        },
        400,
      );
    console.error(
      "Error del servicio Alheir",
      error instanceof Error ? error.name : "desconocido",
    );
    send(
      {
        error:
          "Servicio temporalmente no disponible. Revisa la conexión del servidor.",
      },
      503,
    );
  }
}
