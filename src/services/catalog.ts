import type { Product } from "../types";
import { norm } from "../utils/index.js";
function similar(a: string, b: string) {
  if (a.length < 4 || Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  return (
    a.slice(i + 1) === b.slice(i + 1) ||
    a.slice(i + 1) === b.slice(i) ||
    a.slice(i) === b.slice(i + 1) ||
    a.slice(i) === b[i + 1] + b[i] + b.slice(i + 2)
  );
}
export function search(p: Product, q: string) {
  const str = norm(
    [p.name, p.category, p.sub, p.sku, p.mpn, p.brand, ...p.tags].join(" "),
  );
  return norm(q)
    .split(/\s+/)
    .every((t) => str.includes(t) || str.split(" ").some((w) => similar(t, w)));
}
export function filter(products: Product[], params: URLSearchParams) {
  return products.filter((p) =>
    Array.from(params).every(([k, v]) => {
      switch (k) {
        case "q":
          return search(p, v);
        case "cat":
          return p.category === v;
        case "sub":
          return p.sub === v;
        case "marca":
          return p.brand === v;
        case "desde":
          return p.price >= +v;
        case "hasta":
          return p.price <= +v;
        case "ofertas":
          return !!p.old;
        case "estado":
          return p.inventory === v;
        case "bodega":
          return p.warehouse === v;
        default:
          return (
            !products.some((x) => Object.hasOwn(x.specs, k)) || p.specs[k] === v
          );
      }
    }),
  );
}
export const valid = (p: Product) =>
  !!p.id &&
  !!p.name.trim() &&
  Number.isFinite(p.price) &&
  p.price > 0 &&
  Number.isSafeInteger(p.stock) &&
  p.stock >= 0;

export function productImage(src: string) {
  if (src === "/img/centavo.svg") return true;
  if (/^\/img\/(?:(?:[0-9]|[1-5]\d|6[0-3])\.webp|64\.svg)$/.test(src))
    return true;
  if (!src?.startsWith("https://") || src.length > 1024) return false;
  try {
    const url = new URL(src);
    return (
      !url.username && !url.password && url.hostname.includes(".") && !url.port
    );
  } catch {
    return false;
  }
}
