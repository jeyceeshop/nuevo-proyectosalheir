import { expect, test } from "vitest";
import { existsSync } from "node:fs";
import products from "../src/data/catalog";
import { filter, search, valid } from "../src/services/catalog";
import { synchronize } from "../src/services/inventory";
import { change, totals } from "../src/services/cart";
import { simulate } from "../src/services/payments";
const p = products[0];
test("catálogo e imágenes", () => {
  expect(products.length).toBeGreaterThanOrEqual(180);
  expect(new Set(products.map((p) => p.name)).size).toBe(products.length);
  expect(
    products.every(
      (p) => valid(p) && p.images.every((i) => existsSync("public" + i)),
    ),
  ).toBe(true);
  console.log(products.length, "productos");
});
test("buscador y filtros", () => {
  for (const query of ["lapto hp", "LÁPTOP hp", p.sku, p.mpn, "lpatop"])
    expect(search(p, query)).toBe(true);
  expect(products.filter((p) => search(p, "audifonos")).length).toBeGreaterThan(
    3,
  );
  expect(
    filter(
      products,
      new URLSearchParams("cat=Computación&sub=Laptops&marca=HP&hasta=700"),
    ),
  ).toContain(p);
});
test("cantidades, variantes y descuentos", () => {
  const lines = change([], p, "a", 1)!;
  expect(change(lines, p, "a", 2)).toHaveLength(1);
  expect(change(lines, p, "b", p.stock)).toBeNull();
  expect(change(lines, p, "a", -1)).toBeNull();
  expect(totals(lines, products, 10, 5, 7).total).toBe(659.83);
  expect(totals(lines, products, 5)).toMatchObject({
    taxRate: 7,
    tax: 45.22,
    total: 691.21,
  });
  expect(totals(lines, products, 5, 0, 0).total).toBe(645.99);
});
test("proveedores simulados", () => {
  expect(synchronize([p], 1.24)[0].price).toBe(843.19);
  expect(() => synchronize([], 1.24)).toThrow();
  expect(() => synchronize([{ ...p, price: -1 }], 1.24)).toThrow();
  expect(simulate("Yappy", 20)).toBe(true);
  expect(simulate("BAC", 0)).toBe(false);
});
