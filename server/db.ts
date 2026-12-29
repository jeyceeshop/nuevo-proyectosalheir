import catalog from "../src/data/catalog.js";
import { settings, banners, payments, delivery } from "../src/config/shop.js";
import type { ShopConfig } from "../src/types/index.js";

export type Config = ShopConfig & { coupons: Record<string, number> };
export const defaults: Config = {
  settings,
  banners,
  payments,
  delivery,
  coupons: {},
};
export class Invalid extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}
export type Rpc = <T = unknown>(
  op: string,
  p: Record<string, unknown>,
) => Promise<T>;
export function databaseError(code: string) {
  switch (code) {
    case "42501":
      return new Invalid("Sin autorización para esta operación.", 403);
    case "P0401":
      return new Invalid("Clave incorrecta, vencida o ya utilizada.", 401);
    case "P0421":
      return new Invalid(
        "El pago de Yappy se confirma al verificar el movimiento.",
        409,
      );
    case "P0422":
      return new Invalid(
        "El movimiento no corresponde al pedido o ya fue utilizado.",
        409,
      );
    case "23505":
      return new Invalid("Este PIN o correo ya está en uso.", 409);
    case "P0410":
      return new Invalid(
        "Ya hay un administrador. Retira su rol antes de asignarlo a otra persona.",
        409,
      );
    case "P0409":
      return new Invalid(
        "El registro cambió o ya fue procesado. Actualiza y revisa los datos.",
        409,
      );
    case "P0002":
      return new Invalid("Registro no encontrado.", 404);
    case "23514":
      return new Invalid("Revisa los datos y las reservas pendientes.");
    default:
      return new Invalid("No se pudo completar la operación en Supabase.", 503);
  }
}
export const remote: Rpc = async (op, p) => {
  const url = process.env.SUPABASE_URL,
    key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key || new URL(url).protocol !== "https:")
    throw new Invalid("Conexión de la tienda pendiente de configuración.", 503);
  const path = op.startsWith("cent_")
    ? "alheir_centavo"
    : op.startsWith("button_")
      ? "alheir_yappy_button"
      : op.startsWith("yappy_")
        ? "alheir_yappy"
        : "alheir_rpc";
  const resp = await fetch(new URL("/rest/v1/rpc/" + path, url), {
    method: "POST",
    redirect: "error",
    cache: "no-store",
    headers: {
      "Content-Type": "application/json",
      apikey: key,
      ...(key.startsWith("sb_secret_")
        ? {}
        : { Authorization: "Bearer " + key }),
    },
    body: JSON.stringify({ op, p }),
    signal: AbortSignal.timeout(12000),
  });
  const json = await resp.json();
  if (!resp.ok) {
    if (
      op === "place" &&
      json?.code === "21000" &&
      json.message === "UPDATE requires a WHERE clause"
    )
      throw new Invalid(
        "No se pudo reservar el inventario. El pedido no se guardó. Comunícate con la tienda e indica el código INV-21000.",
        503,
      );
    throw databaseError(json?.code);
  }
  return json;
};
// La inicialización explícita nunca reemplaza un catálogo existente.
export async function initialize(rpc: Rpc, config = defaults) {
  await rpc("seed", { products: catalog, config });
}
