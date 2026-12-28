import { useShop } from "../state/store";
import { totals } from "../services/cart";
export function useTotals(quote = false, home = false) {
  const s = useShop();
  return totals(
    quote ? s.quote : s.cart,
    s.products,
    quote ? 0 : s.coupons[s.coupon] || 0,
    home ? +s.settings.Envío : 0,
    +s.settings.Impuesto,
  );
}
