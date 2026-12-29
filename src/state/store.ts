import { create } from "zustand";
import { persist } from "zustand/middleware";
import catalog from "../data/catalog";
import {
  centProductId,
  settings,
  banners,
  delivery,
  payments,
} from "../config/shop";
import type { Fields, Line, Ticket, Product } from "../types";
import { change } from "../services/cart";
import { api, issue } from "../services/api";
import type { Snapshot, Office } from "../types";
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
  couponPercent: 0,
  revision: 0,
  isAdmin: false,
  adminExpiresAt: 0,
  online: false,
  centCheckout: false,
  yappyEnabled: false,
  yappyButton: null as Snapshot["yappyButton"],
  user: null as Fields | null,
  orders: [] as Ticket[],
  quotes: [] as Ticket[],
  requests: [] as string[],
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
};
let timer: ReturnType<typeof setTimeout>;
export const useShop = create<Store>()(
  persist(
    (set, get) => ({
      ...initial,
      patch: set,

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
        if (p.id === centProductId) {
          get().notify("El producto de prueba se compra por separado.");
          return false;
        }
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
      name: "alheir-store-v2",
      partialize: ({
        cart,
        quote,
        saved,
        fav,
        compare,
        recent,
        history,
        coupon,
      }) => ({ cart, quote, saved, fav, compare, recent, history, coupon }),
    },
  ),
);
export async function refresh(office = false) {
  const { coupon } = useShop.getState();
  const { store, office: data } = await api<{
    store: Snapshot;
    office?: Office;
  }>("load", { office, coupon });
  const ids = new Set(store.products.map((p) => p.id));
  useShop.setState((s) => ({
    ...store,
    online: true,
    coupon: store.couponPercent ? coupon : "",
    cart: s.cart.filter((x) => ids.has(x.id)),
    quote: s.quote.filter((x) => ids.has(x.id)),
  }));
  return data;
}
export async function logout() {
  try {
    await api("logout");
    useShop.setState({
      user: null,
      orders: [],
      quotes: [],
      requests: [],
      isAdmin: false,
      adminExpiresAt: 0,
      cart: [],
      quote: [],
      saved: [],
      fav: [],
      history: [],
      recent: [],
      compare: [],
      coupon: "",
      couponPercent: 0,
    });
  } catch (err) {
    useShop.getState().notify(issue(err));
  }
}
export async function request(topic: string, fields: Fields) {
  await api("message", { topic, fields });
  if (useShop.getState().user) await refresh();
}
