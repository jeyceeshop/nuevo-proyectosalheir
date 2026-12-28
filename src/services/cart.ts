import type { Product, Line } from "../types";
import { settings } from "../config/shop.js";
import { round } from "../utils/index.js";
export function change(
  lines: Line[],
  p: Product,
  variant: string,
  qty: number,
  quote = false,
) {
  const others = lines.filter((x) => x.id !== p.id || x.variant !== variant);
  const max = quote
    ? 999
    : p.stock - others.reduce((a, x) => a + (x.id === p.id ? x.qty : 0), 0);
  if (!Number.isInteger(qty) || qty < 0 || qty > max) return null;
  if (!qty) return others;
  if (others.length === lines.length)
    return [...lines, { id: p.id, variant, qty }];
  return lines.map((x) =>
    x.id === p.id && x.variant === variant ? { ...x, qty } : x,
  );
}
export function totals(
  lines: Line[],
  products: Product[],
  percent = 0,
  shipping = 0,
  rate = Number(settings.Impuesto),
) {
  const cents = lines.reduce(
    (a, x) =>
      a +
      Math.round((products.find((p) => p.id === x.id)?.price || 0) * 100) *
        x.qty,
    0,
  );
  const discount = Math.round((cents * percent) / 100),
    tax = Math.round(((cents - discount) * rate) / 100);
  return {
    subtotal: cents / 100,
    discount: discount / 100,
    shipping,
    tax: tax / 100,
    taxRate: rate,
    total: round((cents - discount + tax) / 100 + shipping),
  };
}
