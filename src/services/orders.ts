import type { Product, Fields, Line, Totals, Ticket } from "../types";
import { stamp } from "../utils/index.js";
export const ticket = (
  prefix: string,
  customer: Fields,
  lines: Line[],
  products: Product[],
  totals: Totals,
): Ticket => ({
  id: prefix + "-" + Date.now().toString().slice(-9),
  date: stamp(),
  stage: 0,
  customer,
  totals,
  items: lines.map((x) => {
    const p = products.find((p) => p.id === x.id)!;
    return { ...x, name: p.name, price: p.price };
  }),
});
