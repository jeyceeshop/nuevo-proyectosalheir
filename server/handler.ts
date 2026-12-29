import {
  buttonEnvironment,
  centAction,
  buttonAction,
  checkButton,
} from "./yappy-button.js";
import { checkDirectory, verifyYappy } from "./yappy.js";
import { randomBytes } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import { z } from "zod";
import { Invalid, type Rpc } from "./db.js";
import {
  authorize,
  authenticate,
  team,
  limit,
  mac,
  credential,
  matches,
  emailSchema,
  passwordSchema,
} from "./auth.js";
import {
  fields,
  manage,
  message,
  place,
  pricing,
  profileFields,
  snapshot,
  type Input,
  percent,
} from "./commerce.js";
import { contact } from "../src/services/fields.js";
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
export function createHandler(rpc: Rpc) {
  return async function handler(req: IncomingMessage, res: ServerResponse) {
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Robots-Tag", "noindex, nofollow, noarchive");
    const send = (value: unknown, status = 200) => {
      res.statusCode = status;
      res.end(JSON.stringify(value));
    };
    try {
      const url = process.env.PUBLIC_SITE_URL;
      if (!url)
        throw new Invalid("Falta configurar la dirección de la tienda.", 503);
      const site = new URL(url);
      if (req.method !== "POST") throw new Invalid("Utiliza POST.", 405);
      if (
        (site.protocol !== "https:" &&
          !["127.0.0.1", "localhost"].includes(site.hostname)) ||
        req.headers.origin !== site.origin ||
        req.headers.host !== site.host ||
        req.headers["x-alheir"] !== "1" ||
        !req.headers["content-type"]?.startsWith("application/json") ||
        (req.headers["sec-fetch-site"] &&
          req.headers["sec-fetch-site"] !== "same-origin")
      )
        throw new Invalid("Origen no permitido.", 403);
      const input: Input = await body(req);
      const cookie = req.headers.cookie?.match(
        /(?:^|;\s*)__Host-alheir=([a-f0-9]{64})(?:;|$)/,
      )?.[1];
      const session = cookie ? mac("session", cookie) : "";
      const setSession = (token: string, maxAge = 28800) =>
        res.setHeader(
          "Set-Cookie",
          "__Host-alheir=" +
            token +
            "; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=" +
            (token ? maxAge : 0),
        );
      const ip = process.env.VERCEL
        ? String(
            req.headers["x-vercel-forwarded-for"] ||
              req.headers["x-forwarded-for"] ||
              "",
          )
            .split(",")[0]
            .trim()
        : req.socket.remoteAddress || "unknown";
      switch (input.action) {
        case "load":
          return send(await snapshot(rpc, session, input));
        case "checkSession": {
          const staff = await authorize(rpc, session, "office");
          return send({ id: staff.id, version: staff.version });
        }
        case "adminLogin":
        case "activate":
        case "recover": {
          const token = await authenticate(rpc, input, ip, session);
          if (token) setSession(token);
          break;
        }
        case "staff_create":
        case "staff_pin":
        case "staff_edit":
        case "staff_status":
        case "staff_role":
        case "generate":
        case "events":
          return send(await team(rpc, session, input));
        case "login":
        case "register": {
          await limit(rpc, "login:" + ip, 35);
          const profile =
            input.action === "register"
              ? fields(input.profile, contact)
              : undefined;
          const email = emailSchema.parse(profile?.Correo ?? input.email),
            password = passwordSchema.parse(input.password);
          await limit(rpc, "auth:" + email, 10);
          const token = randomBytes(32).toString("hex"),
            next = mac("session", token);
          if (profile)
            await rpc("register", {
              session,
              profile,
              email,
              next,
              credential: await credential(password),
            });
          else {
            const row = await rpc<{ id: string; credential: string } | null>(
              "customer_lookup",
              { email },
            );
            if (!(await matches(password, row?.credential)) || !row)
              throw new Invalid("Correo o contraseña incorrectos.", 401);
            await rpc("login", {
              session,
              next,
              id: row.id,
              credential: row.credential,
            });
          }
          setSession(token);
          break;
        }
        case "logout":
          setSession("");
          await rpc("logout", { session });
          break;
        case "profile": {
          const profile = fields(
            input.profile,
            ["Nombre", "Apellido"],
            profileFields.filter(
              (k) => !["Correo", "Nombre", "Apellido"].includes(k),
            ),
          );
          await rpc("profile", { session, profile });
          break;
        }
        case "order":
        case "quote": {
          await limit(rpc, "document:" + ip, 35);
          const { id, token } = await place(rpc, session, input);
          if (token) setSession(token);
          return send({ id });
        }
        case "centDiagnostics":
        case "centValidate":
        case "centOwner":
        case "centStatus":
          return send(await centAction(rpc, session, input.action));
        case "centStart":
          return send(
            await centAction(
              rpc,
              session,
              input.action,
              undefined,
              input.aliasYappy,
            ),
          );
        case "centOpen": {
          const token = randomBytes(32).toString("hex");
          if (
            (await centAction(
              rpc,
              session,
              input.action,
              mac("session", token),
            )) !== true
          )
            throw new Invalid("No se pudo abrir el pago.", 409);
          setSession(token, 900);
          return send({ ok: true });
        }
        case "yappyCheck":
          await authorize(rpc, session, "settings");
          await limit(rpc, "yappy:settings:" + ip, 5);
          return send(
            buttonEnvironment()
              ? await checkButton(rpc)
              : await checkDirectory(rpc),
          );
        case "yappyStart":
        case "yappyStatus":
          return send(await buttonAction(rpc, session, input, ip));
        case "yappyVerify":
          return send(await verifyYappy(rpc, session, input, ip));
        case "track": {
          await limit(rpc, "track:" + ip, 40);
          const email = emailSchema.parse(input.email),
            id = z.string().trim().max(60).parse(input.id).toUpperCase();
          const result = await rpc("track", { email, id });
          if (!result)
            throw new Invalid("Revisa el número de pedido y el correo.", 404);
          return send(result);
        }
        case "coupon": {
          await limit(rpc, "coupon:" + ip, 60);
          return send({
            percent: percent((await pricing(rpc)).config.coupons, input.code),
          });
        }
        case "message":
          await limit(rpc, "contact:" + ip, 20);
          await message(rpc, session, input);
          break;
        default:
          await manage(rpc, session, input);
      }
      send({ ok: true });
    } catch (err) {
      if (err instanceof Invalid)
        return send({ error: err.message }, err.status);
      if (err instanceof z.ZodError)
        return send(
          {
            error:
              "Revisa los datos de " + err.issues[0].path.join(" / ") + ". ",
          },
          400,
        );
      send(
        {
          error:
            "Servicio temporalmente no disponible. Revisa la conexión del servidor.",
        },
        503,
      );
    }
  };
}
