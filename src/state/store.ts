import { create } from "zustand";
import { persist } from "zustand/middleware";
import catalog from "../data/catalog";
import { settings, banners, delivery, payments } from "../config/shop";
import type { Fields, Line, Ticket, Product } from "../types";
import { change, totals } from "../services/cart";
import { profiles } from "../services/users";
import { ticket } from "../services/orders";
export const examples: Ticket[] = profiles.map((customer, i) => {
  const lines = [{ id: catalog[i].id, qty: 1, variant: "" }];
  return {
    ...ticket("PA", customer, lines, catalog, totals(lines, catalog)),
    id: "PA-100" + i,
    stage: i + 2,
  };
});
const initial = {
  products: catalog,
  settings,
  banners,
  delivery,
  payments,
  cart: [] as Line[],
  quote: [] as Line[],
  saved: [] as string[],
  fav: [] as string[],
  compare: [] as string[],
  recent: [] as string[],
  history: [] as string[],
  coupon: "",
  coupons: { ALHEIR10: 10, BIENVENIDO5: 5 } as Record<string, number>,
  user: null as Fields | null,
  users: profiles,
  orders: examples,
  quotes: [] as Ticket[],
  requests: [] as string[],
  logs: [] as string[],
  factors: {} as Record<string, number>,
  moves: [] as string[],
  panel: "",
  toast: "",
};
type State = typeof initial;
type Store = State & {
  patch: (data: Partial<State>) => void;
  notify: (s: string) => void;
  toggle: (k: "fav" | "compare" | "saved", id: string) => void;
  add: (
    p: Product,
    qty?: number,
    variant?: string,
    key?: "cart" | "quote",
    open?: boolean,
  ) => boolean;
  reset: () => void;
};
let timer: ReturnType<typeof setTimeout>;
export const useShop = create<Store>()(
  persist(
    (set, get) => ({
      ...initial,
      patch: set,
      reset: () => set(initial),
      notify: (toast) => {
        clearTimeout(timer);
        set({ toast });
        timer = setTimeout(() => set({ toast: "" }), 2600);
      },
      toggle: (k, id) => {
        const list = get()[k],
          exists = list.includes(id);
        if (!exists && k === "compare" && list.length >= 4)
          return get().notify("Puedes comparar hasta cuatro productos");
        set({ [k]: exists ? list.filter((x) => x !== id) : [...list, id] });
        get().notify(
          exists
            ? "Producto retirado"
            : k === "compare"
              ? "Añadido al comparador"
              : "Producto guardado",
        );
      },
      add: (
        p,
        qty = 1,
        variant = p.variants[0] || "",
        key = "cart",
        open = true,
      ) => {
        const lines = get()[key],
          next = change(
            lines,
            p,
            variant,
            (lines.find((x) => x.id === p.id && x.variant === variant)?.qty ||
              0) + qty,
            key === "quote",
          );
        if (!next || qty < 1) {
          get().notify("Cantidad no disponible");
          return false;
        }
        set({ [key]: next, panel: open && key === "cart" ? "cart" : "" });
        get().notify(
          key === "cart"
            ? "Producto agregado al carrito"
            : "Añadido a la cotización",
        );
        return true;
      },
    }),
    {
      name: "alheir-demo-v1",
      version: 1,
      migrate: (persisted, version) => {
        const saved = persisted as State;
        // Actualiza el valor inicial anterior sin recalcular documentos emitidos.
        if (version === 0 && saved.settings.Impuesto === "0") {
          saved.settings.Impuesto = settings.Impuesto;
        }
        return saved;
      },
      partialize: (s) => ({ ...s, panel: "", toast: "" }),
    },
  ),
);
