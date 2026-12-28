import type { Product } from "../types";
import { valid } from "./catalog.js";
import { round } from "../utils/index.js";
export function stockOf(p: Product, stock: number): Product {
  return {
    ...p,
    stock,
    inventory:
      stock === 0
        ? "Agotado"
        : stock <= 3
          ? "Últimas unidades"
          : p.warehouse === "Externa"
            ? "Bodega externa"
            : "Disponible",
  };
}
export function synchronize(list: Product[], factor: number) {
  if (
    !list.length ||
    !Number.isFinite(factor) ||
    factor < 1 ||
    factor > 10 ||
    !list.every(valid)
  )
    throw Error("Verifica catálogo y multiplicador");
  return list.map((p) => ({
    ...p,
    price: round(p.price * factor),
    old: undefined,
  }));
}
