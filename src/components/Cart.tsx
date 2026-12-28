import { Link } from "react-router-dom";
import { useState } from "react";
import { Trash2 } from "lucide-react";
import { useShop } from "../state/store";
import { api, issue } from "../services/api";
import { change } from "../services/cart";
import { useTotals } from "../hooks/useTotals";
import { taxLabel, usd, uniq } from "../utils";
import { Page, Qty, Modal, Empty } from "./common";
import { Rail } from "./Products";
import type { Totals } from "../types";
export function Amounts({ v }: { v: Totals }) {
  return (
    <div className="stack">
      {Object.entries({
        Subtotal: v.subtotal,
        Descuento: -v.discount,
        Envío: v.shipping,
        [taxLabel(v.taxRate)]: v.tax,
      }).map(([k, n]) => (
        <div className="row between" key={k}>
          {k}
          <span>{usd(n || 0)}</span>
        </div>
      ))}
      <hr />
      <h3 className="row between">
        Total USD <span>{usd(v.total)}</span>
      </h3>
    </div>
  );
}
export function Lines({
  quote = false,
  read = false,
}: {
  quote?: boolean;
  read?: boolean;
}) {
  const s = useShop(),
    key = quote ? "quote" : "cart";
  return (
    <>
      {s[key].map((x) => {
        const p = s.products.find((p) => p.id === x.id)!;
        if (!p) return null;
        function update(n: number) {
          const next = change(s[key], p, x.variant, n, quote);
          if (next) s.patch({ [key]: next });
          else s.notify("Cantidad no disponible en inventario");
        }
        return (
          <div className="line" key={x.id + x.variant}>
            <img width="86" src={p.images[0]} alt="" />
            <div className="stack grow">
              <Link to={"/producto/" + p.id}>{p.name}</Link>
              <small>{x.variant}</small>
              <div className="row between flex-wrap">
                {read ? (
                  x.qty + " unidades"
                ) : (
                  <Qty
                    value={x.qty}
                    max={quote ? 999 : p.stock}
                    onChange={update}
                  />
                )}
                <b>{usd(p.price * x.qty)}</b>
                {!read && (
                  <button
                    title="Eliminar"
                    onClick={() =>
                      confirm("¿Eliminar este producto?") && update(0)
                    }
                  >
                    <Trash2 />
                  </button>
                )}
              </div>
              {!quote && !read && (
                <button
                  className="link"
                  onClick={() => {
                    s.patch({ saved: uniq([x.id, ...s.saved]) });
                    update(0);
                  }}
                >
                  Guardar para después
                </button>
              )}
            </div>
          </div>
        );
      })}
    </>
  );
}
export function Cart({ drawer = false }: { drawer?: boolean }) {
  const s = useShop(),
    [code, C] = useState(s.coupon),
    [home, H] = useState(!s.delivery.includes("Retiro en tienda")),
    v = useTotals(false, home);
  const content = s.cart.length ? (
    <div className={drawer ? "stack" : "checkout"}>
      <div>
        <Lines />
      </div>
      <div className="box stack">
        <h2>Resumen</h2>
        {s.coupon ? (
          <button onClick={() => s.patch({ coupon: "", couponPercent: 0 })}>
            {s.coupon} · Quitar cupón
          </button>
        ) : (
          <form
            className="row"
            onSubmit={async (e) => {
              e.preventDefault();
              const k = code.trim().toUpperCase();
              try {
                const { percent } = await api<{ percent: number }>("coupon", {
                  code: k,
                });
                if (percent) {
                  s.patch({ coupon: k, couponPercent: percent });
                  s.notify("Cupón aplicado");
                } else s.notify("Cupón no válido");
              } catch (err) {
                s.notify(issue(err));
              }
            }}
          >
            <input
              placeholder="Cupón"
              aria-label="Cupón"
              value={code}
              onChange={(e) => C(e.target.value)}
            />
            <button className="link">Aplicar</button>
          </form>
        )}
        <select
          aria-label="Estimar envío"
          value={home ? "Entrega a domicilio" : "Retiro en tienda"}
          onChange={(e) => H(e.target.value === "Entrega a domicilio")}
        >
          {s.delivery.map((d) => (
            <option key={d}>{d}</option>
          ))}
        </select>
        <Amounts v={v} />
        {s.online ? (
          <Link className="btn" to={"/checkout" + (home ? "?envio=1" : "")}>
            Finalizar compra
          </Link>
        ) : (
          <p className="notice">
            Las compras están temporalmente deshabilitadas.
          </p>
        )}
        {drawer && (
          <Link className="link" to="/carrito">
            Ver carrito completo
          </Link>
        )}
        <Link to="/catalogo">Continuar comprando</Link>
      </div>
    </div>
  ) : (
    <Empty text="Tu carrito está vacío" />
  );
  return drawer ? (
    <Modal title="Tu carrito" close={() => s.patch({ panel: "" })}>
      {content}
    </Modal>
  ) : (
    <Page title="Carrito de compras">
      {content}
      <Rail
        title="Guardados para después"
        items={s.products.filter((p) => s.saved.includes(p.id))}
      />
      <Rail
        title="También te puede interesar"
        items={s.products
          .filter((p) => p.stock && !s.cart.some((x) => x.id === p.id))
          .slice(0, 8)}
      />
    </Page>
  );
}
