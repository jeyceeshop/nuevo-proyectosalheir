export const taxLabel = (rate?: number) =>
  rate === undefined ? "ITBMS" : `ITBMS (${rate} %)`;
export const usd = (v: number) =>
  v.toLocaleString("en-US", { style: "currency", currency: "USD" });
export const round = (v: number) =>
  Math.round((v + Number.EPSILON) * 100) / 100;
export const norm = (v: string) =>
  v
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
export const uniq = (a: string[]) => [...new Set(a.filter(Boolean))];
export const path = (cat: string, sub = "") =>
  "/catalogo?" + new URLSearchParams(sub ? { cat, sub } : { cat });
export const stamp = () => new Date().toLocaleString("es-PA");
