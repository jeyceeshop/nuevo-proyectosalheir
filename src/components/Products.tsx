import {
  Heart,
  Scale,
  Eye,
  ShoppingCart,
  ChevronLeft,
  ChevronRight,
  ArrowRight,
} from "lucide-react";
import { useRef, useState } from "react";
import { Link } from "react-router-dom";
import { centProductId, centCheckout } from "../config/shop";
import type { Product } from "../types";
import { usd } from "../utils";
import { useShop } from "../state/store";
import { Modal } from "./common";
export function Price({ p }: { p: Product }) {
  return (
    <div className="price">
      {usd(p.price)} {p.old && <del>{usd(p.old)}</del>}
    </div>
  );
}
export function Actions({ p }: { p: Product }) {
  const { toggle, fav, compare } = useShop();
  return (
    <>
      <button
        title="Favoritos"
        aria-pressed={fav.includes(p.id)}
        onClick={() => toggle("fav", p.id)}
      >
        <Heart fill={fav.includes(p.id) ? "currentColor" : "none"} />
      </button>
      <button
        title="Comparar"
        aria-pressed={compare.includes(p.id)}
        onClick={() => toggle("compare", p.id)}
      >
        <Scale />
      </button>
    </>
  );
}
export function Buy({ p }: { p: Product }) {
  const { add } = useShop();
  if (p.id === centProductId && p.stock)
    return (
      <Link className="btn" to={centCheckout}>
        Comprar ahora
      </Link>
    );
  return p.stock ? (
    <button className="btn" onClick={() => add(p)}>
      <ShoppingCart />
      Agregar
    </button>
  ) : (
    <Link className="btn outlineBtn" to={"/producto/" + p.id}>
      Consultar
    </Link>
  );
}
export function Card({ p }: { p: Product }) {
  const [quick, set] = useState(false),
    url = "/producto/" + p.id;
  return (
    <article className="card">
      <Link className="photo" to={url}>
        <img
          alt={p.name}
          loading="lazy"
          width="240"
          height="240"
          src={p.images[0]}
        />
        {p.images[1] && (
          <img
            alt=""
            width="240"
            height="240"
            loading="lazy"
            src={p.images[1]}
          />
        )}
      </Link>
      {p.old && (
        <b className="sale">−{Math.round(100 - (p.price / p.old) * 100)}%</b>
      )}
      <div className="tools">
        <Actions p={p} />
        <button title="Vista rápida" onClick={() => set(true)}>
          <Eye />
        </button>
      </div>
      <div className="info">
        <small>{p.brand}</small>
        <Link to={url} className="name">
          {p.name}
        </Link>
        <Price p={p} />
        <div
          className={"stock " + (!p.stock ? "out" : p.stock <= 3 ? "low" : "")}
        >
          {p.inventory}
          {p.stock > 0 && p.inventory !== "Bodega externa"
            ? " · Bodega " + p.warehouse.toLowerCase()
            : ""}
        </div>
        <Buy p={p} />
      </div>
      {quick && (
        <Modal center title={p.brand} close={() => set(false)}>
          <div className="split">
            <img src={p.images[0]} alt={p.name} />
            <div className="stack">
              <h3>{p.name}</h3>
              <Price p={p} />
              <p>{p.inventory}</p>
              <Buy p={p} />
              <Link className="link" to={url}>
                Ver ficha completa
              </Link>
            </div>
          </div>
        </Modal>
      )}
    </article>
  );
}
export function Grid({
  items,
  mode = "",
}: {
  items: Product[];
  mode?: string;
}) {
  return (
    <div className={"products " + mode}>
      {items.map((p) => (
        <Card p={p} key={p.id} />
      ))}
    </div>
  );
}
export function Rail({
  title,
  items,
  to,
  children,
}: {
  title: string;
  items: Product[];
  to?: string;
  children?: React.ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  function move(dir: number) {
    const box = ref.current!;
    box.scrollBy({ left: dir * box.clientWidth, behavior: "smooth" });
  }
  if (!items.length) return null;
  return (
    <section className="wrap blockSpace">
      <div className="row between">
        <h2>{title}</h2>
        <div className="row">
          {to && (
            <Link className="link" to={to}>
              Ver todo <ArrowRight />
            </Link>
          )}
          {items.length > 5 && (
            <div className="row arrows">
              <button title="Anteriores" onClick={() => move(-1)}>
                <ChevronLeft />
              </button>
              <button title="Siguientes" onClick={() => move(1)}>
                <ChevronRight />
              </button>
            </div>
          )}
        </div>
      </div>
      {children}
      <div className="rail" ref={ref}>
        {items.map((p) => (
          <Card p={p} key={p.id} />
        ))}
      </div>
    </section>
  );
}
