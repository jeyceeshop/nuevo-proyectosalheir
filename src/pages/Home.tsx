import { useState, useEffect, useRef } from "react";
import { Link } from "react-router-dom";
import { useReducedMotion } from "motion/react";
import {
  ChevronRight,
  ChevronLeft,
  ArrowRight,
  Pause,
  Play,
  Truck,
  CreditCard,
  Headphones,
  ShieldCheck,
  ArrowUpRight,
} from "lucide-react";
import { categories } from "../data/catalog";
import { articles } from "../data/content";
import { path, uniq } from "../utils";
import { useShop } from "../state/store";
import { Rail } from "../components/Products";
import type { Product } from "../types";
function Hero() {
  const active = useShop((s) => s.banners).filter((b) => b.active);
  const [index, set] = useState(0),
    reduced = useReducedMotion(),
    [paused, P] = useState(false),
    start = useRef(0);
  const i = index % active.length,
    b = active[i];
  useEffect(() => {
    if (!paused && !reduced && active.length) {
      const t = setTimeout(() => set(i + 1), 12000);
      return () => clearTimeout(t);
    }
  }, [paused, reduced, i, active.length]);
  if (!b) return null;
  const first = b.img === "/img/hero.webp";
  function next(d: number) {
    set((i + d + active.length) % active.length);
  }
  return (
    <section
      aria-label="Campañas"
      className={first ? "hero heroLaptop" : "hero"}
      onTouchStart={(e) => (start.current = e.touches[0].clientX)}
      onTouchEnd={(e) => {
        const d = start.current - e.changedTouches[0].clientX;
        if (Math.abs(d) > 50) next(Math.sign(d));
      }}
    >
      <div key={i} className="scene">
        <picture>
          {first && (
            <source media="(max-width:680px)" srcSet="/img/mobile.webp" />
          )}
          <img
            src={b.img}
            alt=""
            fetchPriority="high"
            width="2172"
            height="724"
          />
        </picture>
        <div className="wrap">
          <div className="heroCopy">
            <div className="eyebrow">{b.tag}</div>
            <h1>
              {b.title === "Tecnología que impulsa tus ideas." ? (
                <>
                  Tecnología que
                  <br />
                  <em>impulsa tus ideas.</em>
                </>
              ) : (
                b.title
              )}
            </h1>
            <div className="row">
              <Link className="btn" to={b.to}>
                {b.cta}
                <ArrowRight />
              </Link>
              <Link className="btn outlineBtn" to="/ofertas">
                Ver ofertas
              </Link>
            </div>
          </div>
        </div>
      </div>
      {active.length > 1 && (
        <div className="wrap heroControls row between">
          <div className="row">
            <span aria-hidden="true">{String(i + 1).padStart(2, "0")}</span>
            <div className="steps">
              {active.map((x, n) => (
                <button
                  aria-label={"Campaña " + (n + 1)}
                  aria-current={n === i ? "true" : undefined}
                  key={x.title + n}
                  onClick={() => set(n)}
                />
              ))}
            </div>
            <span aria-hidden="true">
              {String(active.length).padStart(2, "0")}
            </span>
            {!reduced && (
              <button
                title={paused ? "Reproducir" : "Pausar"}
                onClick={() => P(!paused)}
              >
                {paused ? <Play /> : <Pause />}
              </button>
            )}
          </div>
          <div className="row heroArrows">
            <button title="Campaña anterior" onClick={() => next(-1)}>
              <ChevronLeft />
            </button>
            <button title="Siguiente campaña" onClick={() => next(1)}>
              <ChevronRight />
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
export function Brands() {
  return (
    <div className="brands">
      {uniq(useShop((s) => s.products).map((p) => p.brand)).map((b) => (
        <Link to={"/catalogo?marca=" + encodeURIComponent(b)} key={b}>
          {b}
        </Link>
      ))}
    </div>
  );
}
export function Blog() {
  return (
    <div className="blog">
      {articles.map(([name, image], i) => (
        <Link to={"/blog/" + i} key={name}>
          <img src={"/img/" + image + ".webp"} loading="lazy" alt="" />
          <h3>
            {name} <ArrowUpRight />
          </h3>
        </Link>
      ))}
    </div>
  );
}
export function Recommended() {
  const { products, recent } = useShop();
  const seen = recent
    .map((id) => products.find((p) => p.id === id))
    .filter((p): p is Product => !!p);
  return (
    <>
      <Rail
        title="Recomendados para ti"
        items={products
          .filter(
            (p) =>
              !recent.includes(p.id) &&
              p.stock > 0 &&
              (seen.length
                ? seen.some((x) => x.category === p.category)
                : +p.id.slice(-2) % 7 === 0),
          )
          .filter(
            (p, i, list) =>
              list.findIndex((x) => x.images[0] === p.images[0]) === i,
          )
          .slice(0, 10)}
      />
      <Rail title="Vistos recientemente" items={seen} />
    </>
  );
}
function BelowFold() {
  const anchor = useRef<HTMLDivElement>(null);
  const [visible, set] = useState(false);
  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting) {
          set(true);
          observer.disconnect();
        }
      },
      { rootMargin: "50px" },
    );
    observer.observe(anchor.current!);
    return () => observer.disconnect();
  }, []);
  return (
    <div ref={anchor} style={{ minHeight: "80vh" }}>
      {visible && <Showcase />}
    </div>
  );
}
export default function Home() {
  const settings = useShop((s) => s.settings);
  return (
    <>
      <Hero />
      <div className="benefits">
        <div className="wrap">
          {[Truck, CreditCard, Headphones, ShieldCheck].map((Icon, i) => (
            <Link
              key={i}
              to={["/entrega", "/pagos", "/contacto", "/garantias"][i]}
            >
              <Icon />
              <div>
                <b>
                  {
                    [
                      "Opciones de entrega",
                      "Métodos de pago",
                      "Atención personalizada",
                      "Garantía y soporte",
                    ][i]
                  }
                </b>
                <small>
                  {settings[["Entrega", "Pago", "Atención", "Garantía"][i]]}
                </small>
              </div>
            </Link>
          ))}
        </div>
      </div>
      <section className="wrap blockSpace categories">
        <div className="row between">
          <h2>Explora por categoría</h2>
          <Link className="link" to="/catalogo">
            Ver todas <ArrowRight />
          </Link>
        </div>
        <div className="tiles">
          {categories.slice(0, 8).map((c, i) => (
            <Link key={c} to={path(c)}>
              <div>
                <img
                  width="135"
                  height="135"
                  src={`/img/categoria-${i}.webp`}
                  alt=""
                />
              </div>
              {c}
            </Link>
          ))}
        </div>
      </section>
      <BelowFold />
    </>
  );
}
function Showcase() {
  const { products } = useShop(),
    [tab, T] = useState("Todos");
  const offers = products
    .filter((p) => p.old)
    .sort((a, b) => Number(!!b.featured) - Number(!!a.featured));
  const diverse = (items: Product[]) =>
    [
      ...new Set([
        ...categories
          .map((c) => items.find((p) => p.category === c))
          .filter((x): x is Product => !!x),
        ...items,
      ]),
    ].slice(0, 12);
  return (
    <>
      <Rail title="Ofertas destacadas" items={diverse(offers)} to="/ofertas" />
      <section className="wrap promo">
        {[
          "Equipa tu espacio de trabajo",
          "Universo gaming",
          "Todo para tu smartphone",
        ].map((t, i) => (
          <Link to={path(["Oficina", "Gaming", "Celulares"][i])} key={t}>
            <img loading="lazy" src={`/img/ambiente-${i}.webp`} alt="" />
            <h2>
              {t}
              <ArrowRight />
            </h2>
          </Link>
        ))}
      </section>
      <Rail
        title="Los más vendidos"
        items={
          tab === "Todos"
            ? diverse(products.filter((p) => p.stock > 0).reverse())
            : products.filter((p) => p.category === tab).slice(0, 10)
        }
      >
        <div className="tabs">
          {["Todos", ...categories.slice(0, 5)].map((c) => (
            <button key={c} aria-pressed={tab === c} onClick={() => T(c)}>
              {c}
            </button>
          ))}
        </div>
      </Rail>
      <section className="wrap blockSpace">
        <div className="row between">
          <h2>Compra por marca</h2>
          <Link to="/marcas" className="link">
            Ver todas <ArrowRight />
          </Link>
        </div>
        <Brands />
      </section>
      <Rail
        title="Novedades tecnológicas"
        items={[...products]
          .sort((a, b) => b.date.localeCompare(a.date))
          .slice(0, 10)}
      />
      <section className="corp homeBusiness">
        <div className="wrap">
          <div className="eyebrow">Alheir empresas</div>
          <h2>Soluciones para tu empresa</h2>
          <p>
            Equipamiento empresarial, infraestructura y redes. Recibe asesoría
            personalizada para tus compras por volumen.
          </p>
          <Link className="btn" to="/empresas">
            Solicitar cotización <ArrowRight />
          </Link>
        </div>
      </section>
      <Recommended />
      <section className="wrap blockSpace">
        <div className="row between">
          <h2>Blog tecnológico</h2>
          <Link to="/blog" className="link">
            Ver blog <ArrowRight />
          </Link>
        </div>
        <Blog />
      </section>
    </>
  );
}
