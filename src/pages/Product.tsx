import { motion, MotionConfig } from "motion/react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useEffect, useState } from "react";
import {
  Share2,
  ZoomIn,
  Truck,
  ShoppingCart,
  MessageCircle,
  Heart,
  Scale,
} from "lucide-react";
import { useShop } from "../state/store";
import { path, uniq, usd } from "../utils";
import { Price, Rail } from "../components/Products";
import { Modal, Qty, Empty } from "../components/common";
export default function ProductPage() {
  const { id } = useParams(),
    s = useShop(),
    p = s.products.find((p) => p.id === id),
    nav = useNavigate();
  const [pic, I] = useState(0),
    [modal, M] = useState(""),
    [qty, Q] = useState(1),
    [variant, V] = useState(p?.variants[0] || "");
  useEffect(() => {
    if (p) s.patch({ recent: uniq([p.id, ...s.recent]).slice(0, 12) });
  }, [id]);
  if (!p) return <Empty text="Producto no disponible" />;
  function buy(now = false) {
    if (p && s.add(p, qty, variant, "cart", !now) && now) nav("/checkout");
  }
  const compatible = s.products.filter(
    (x) =>
      x.stock &&
      (p.sub === "Procesadores"
        ? x.sub === "Componentes" && x.specs.Socket === p.specs.Socket
        : p.category === "Celulares"
          ? x.sub === "Cargadores"
          : x.sub === "Protectores"),
  );
  return (
    <div className="wrap page">
      <div className="crumb">
        <Link to="/">Inicio</Link> /{" "}
        <Link to={path(p.category)}>{p.category}</Link> /{" "}
        <Link to={path(p.category, p.sub)}>{p.sub}</Link> / {p.brand}
      </div>
      <div className="split detail">
        <div>
          <button className="zoom" onClick={() => M("Vista ampliada")}>
            <MotionConfig reducedMotion="user">
              <motion.img
                key={pic}
                initial={{ opacity: 0.6 }}
                animate={{ opacity: 1 }}
                transition={{ duration: 0.18 }}
                width="460"
                height="460"
                src={p.images[pic]}
                alt={p.name}
              />
            </MotionConfig>
            <ZoomIn />
          </button>
          <div className="row">
            {p.images.map((src, i) => (
              <button key={src} aria-pressed={i === pic} onClick={() => I(i)}>
                <img width="72" src={src} alt={"Vista " + (i + 1)} />
              </button>
            ))}
          </div>
        </div>
        <div className="stack">
          <Link
            className="link"
            to={"/catalogo?marca=" + encodeURIComponent(p.brand)}
          >
            {p.brand}
          </Link>
          <h1>{p.name}</h1>
          <small>
            SKU {p.sku} · MPN {p.mpn} · Demostración
          </small>
          <Price p={p} />
          {p.old && <b>Ahorras {usd(p.old - p.price)}</b>}
          <b>
            {p.inventory} · Bodega {p.warehouse.toLowerCase()} · {p.stock}{" "}
            unidades
          </b>
          {p.variants.length > 0 && (
            <label>
              Variación
              <select value={variant} onChange={(e) => V(e.target.value)}>
                {p.variants.map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            </label>
          )}
          <div className="row flex-wrap">
            {Object.entries(p.specs).map(([k, v]) => (
              <span key={k} className="chip">
                {v}
              </span>
            ))}
          </div>
          <Link to="/entrega" className="row">
            <Truck />
            {s.delivery.join(" o ")}
          </Link>
          {!!p.stock && (
            <>
              <div className="row">
                <Qty value={qty} max={p.stock} onChange={Q} />
                <button className="btn grow" onClick={() => buy()}>
                  <ShoppingCart />
                  Agregar al carrito
                </button>
              </div>
              <button className="btn navy" onClick={() => buy(true)}>
                Comprar ahora
              </button>
              <div className="mobile buyBar">
                <b>{usd(p.price)}</b>
                <button className="btn" onClick={() => buy()}>
                  Agregar al carrito
                </button>
              </div>
            </>
          )}
          <div className="row flex-wrap">
            {(["fav", "compare"] as const).map((k, i) => (
              <button
                key={k}
                aria-pressed={s[k].includes(p.id)}
                onClick={() => s.toggle(k, p.id)}
              >
                {i ? <Scale /> : <Heart />}
                {i ? "Comparar" : "Favoritos"}
              </button>
            ))}
            <button
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(location.href);
                  s.notify("Enlace copiado");
                } catch {
                  M("Compartir");
                }
              }}
            >
              <Share2 />
              Compartir
            </button>
          </div>
          <div className="row flex-wrap">
            <button
              className="link"
              onClick={() => {
                if (s.add(p, qty, variant, "quote")) nav("/empresas");
              }}
            >
              Solicitar cotización
            </button>
            <button onClick={() => M("WhatsApp · Demostración")}>
              <MessageCircle />
              WhatsApp
            </button>
          </div>
        </div>
      </div>
      <section className="blockSpace">
        <h2>Descripción</h2>
        <p>{p.description}</p>
        <details open>
          <summary>Ficha técnica</summary>
          {Object.entries(p.specs).map(([k, v]) => (
            <div key={k} className="row between py-2">
              {k}
              <b>{v}</b>
            </div>
          ))}
        </details>
        <details>
          <summary>Garantía</summary>
          {p.warranty}
        </details>
        <details>
          <summary>Entrega</summary>
          {s.settings.Entrega}. Disponibilidad de referencia en Panamá.
        </details>
        <details>
          <summary>Preguntas frecuentes</summary>¿La imagen es exacta? Es una
          referencia de la familia del producto. Verifica modelo y configuración
          antes de comprar.
        </details>
      </section>
      <Rail
        title="Productos compatibles"
        items={compatible.filter((x) => x.id !== id)}
      />
      <Rail
        title="Productos relacionados"
        items={s.products.filter((x) => p.related.includes(x.id))}
      />
      <Rail
        title="Comprados juntos"
        items={s.products
          .filter(
            (x) =>
              x.category !== p.category &&
              x.stock &&
              ["Ratones", "Bocinas", "Protectores"].includes(x.sub),
          )
          .slice(0, 8)}
      />
      {modal && (
        <Modal center title={modal} close={() => M("")}>
          {modal === "Vista ampliada" ? (
            <img className="w-full" src={p.images[pic]} alt={p.name} />
          ) : modal === "Compartir" ? (
            <input readOnly value={location.href} />
          ) : (
            <p>
              Hola, quisiera consultar por {p.name} ({p.sku}).
              <br />
              Vista previa de prueba. No se enviará ningún mensaje.
            </p>
          )}
        </Modal>
      )}
    </div>
  );
}
