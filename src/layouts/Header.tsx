import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import {
  Headphones,
  Truck,
  Building2,
  MapPin,
  UserRound,
  Heart,
  Scale,
  ShoppingCart,
  Menu,
  Search,
  ChevronDown,
  Tag,
  House,
  LayoutGrid,
  Mail,
} from "lucide-react";
import { useShop } from "../state/store";
import { categories, groups } from "../data/catalog";
import { search } from "../services/catalog";
import { path, usd, uniq } from "../utils";
import { Logo, Modal } from "../components/common";
import { useTotals } from "../hooks/useTotals";
function Finder() {
  const s = useShop(),
    nav = useNavigate(),
    loc = useLocation();
  const [q, Q] = useState(""),
    [cat, C] = useState(""),
    [show, S] = useState(false),
    [active, A] = useState(-1);
  useEffect(() => {
    S(false);
    Q(new URLSearchParams(loc.search).get("q") || "");
    A(-1);
  }, [loc]);
  const found =
    !show || !q
      ? []
      : s.products.filter((p) => (!cat || p.category === cat) && search(p, q));
  function go(t: string, url?: string) {
    if (t.trim())
      s.patch({ history: uniq([t.trim(), ...s.history]).slice(0, 5) });
    nav(
      url ||
        "/catalogo?" +
          new URLSearchParams({ ...(cat ? { cat } : {}), q: t.trim() }),
    );
    S(false);
  }
  const options =
    q.trim() && found.length
      ? found
          .slice(0, 5)
          .map((p) => ({ t: p.name, url: "/producto/" + p.id, p }))
      : uniq([
          ...s.history,
          "Laptop HP",
          "Audífonos",
          "Samsung",
          "Monitores",
        ]).map((t) => ({ t, url: "", p: undefined }));
  return (
    <form
      className="search"
      role="search"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) S(false);
      }}
      onSubmit={(e) => {
        e.preventDefault();
        const item = options[active];
        go(item?.t || q, item?.url);
      }}
    >
      <select
        aria-label="Buscar en categoría"
        value={cat}
        onChange={(e) => C(e.target.value)}
      >
        <option value="">Todas</option>
        {categories.map((c) => (
          <option key={c}>{c}</option>
        ))}
      </select>
      <input
        aria-label="Buscar productos"
        value={q}
        placeholder="Buscar productos, marcas o modelos..."
        autoComplete="off"
        onFocus={() => S(true)}
        onChange={(e) => {
          Q(e.target.value);
          S(true);
          A(-1);
        }}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            S(false);
            A(-1);
          }
          if (["ArrowUp", "ArrowDown"].includes(e.key)) {
            e.preventDefault();
            S(true);
            A(
              (active + (e.key === "ArrowDown" ? 1 : -1) + options.length) %
                options.length,
            );
          }
        }}
      />
      <button aria-label="Buscar">
        <Search />
      </button>
      {show && (
        <div className="suggest">
          <b>
            {!q
              ? "Recientes y populares"
              : found.length
                ? "Sugerencias"
                : "Sin coincidencias. Prueba con"}
          </b>
          {options.map(({ t, url, p }, i) => (
            <button
              className={active === i ? "selected" : ""}
              type="button"
              key={t}
              onClick={() => go(t, url)}
            >
              {p && <img src={p.images[0]} width="42" alt="" />}
              {t}
              {p && <b>{usd(p.price)}</b>}
            </button>
          ))}
          {q && (
            <div className="row flex-wrap">
              {uniq(found.map((p) => p.category))
                .slice(0, 3)
                .map((c) => (
                  <Link key={c} to={path(c)}>
                    {c}
                  </Link>
                ))}
              {uniq(found.map((p) => p.brand))
                .slice(0, 3)
                .map((b) => (
                  <Link key={b} to={"/catalogo?marca=" + encodeURIComponent(b)}>
                    {b}
                  </Link>
                ))}
            </div>
          )}
        </div>
      )}
    </form>
  );
}
export function Header() {
  const s = useShop(),
    loc = useLocation(),
    total = useTotals(),
    [mega, M] = useState(false),
    [compact, K] = useState(false);
  const count = s.cart.reduce((a, x) => a + x.qty, 0),
    open = () => s.patch({ panel: "cart" }),
    menu = () => s.patch({ panel: "menu" });
  const hover = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => {
    M(false);
    if (s.panel) s.patch({ panel: "" });
  }, [loc]);
  useEffect(() => {
    function scroll() {
      K(scrollY > 130);
    }
    function esc(e: KeyboardEvent) {
      if (e.key === "Escape") M(false);
    }
    addEventListener("scroll", scroll);
    addEventListener("keydown", esc);
    return () => {
      removeEventListener("scroll", scroll);
      removeEventListener("keydown", esc);
    };
  }, []);
  const links = (
    <>
      <Link className="offer" to="/ofertas">
        <Tag />
        Ofertas
      </Link>
      <Link to="/marcas">Marcas</Link>
      <Link to="/empresas">Empresas</Link>
    </>
  );
  return (
    <>
      <div className="top">
        <div className="wrap row between">
          <div className="row">
            <span>
              <MapPin />
              Panamá
            </span>
            <span className="demo">Demo</span>
            <Link to="/ayuda">
              <Headphones />
              Atención al cliente
            </Link>
            <Link to="/contacto">
              <Mail />
              Contacto
            </Link>
          </div>
          <div className="row">
            <Link to="/seguimiento">
              <Truck />
              Seguimiento de pedidos
            </Link>
            <Link to="/empresas">
              <Building2 />
              Ventas corporativas
            </Link>
          </div>
        </div>
      </div>
      <header
        className={compact ? "compact" : ""}
        onMouseLeave={() => {
          clearTimeout(hover.current);
          M(false);
        }}
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget)) M(false);
        }}
      >
        <div className="wrap mainHead" onMouseEnter={() => M(false)}>
          <button className="mobile" title="Menú" onClick={menu}>
            <Menu />
          </button>
          <Logo />
          <Finder />
          <div className="headActions">
            <Link to="/cuenta">
              <UserRound />
              <span>Mi cuenta</span>
            </Link>
            <Link title="Favoritos" to="/favoritos">
              <Heart />
              {!!s.fav.length && <i>{s.fav.length}</i>}
            </Link>
            <Link title="Comparar" to="/comparar">
              <Scale />
              {!!s.compare.length && <i>{s.compare.length}</i>}
            </Link>
            <button aria-label="Carrito" onClick={open}>
              <ShoppingCart />
              <i>{count}</i>
              <span>
                Carrito<b>{usd(total.subtotal)}</b>
              </span>
            </button>
          </div>
        </div>
        <nav>
          <div className="wrap">
            <button
              aria-expanded={mega}
              onMouseEnter={() => {
                hover.current = setTimeout(() => M(true), 200);
              }}
              onMouseLeave={() => clearTimeout(hover.current)}
              onClick={() => {
                clearTimeout(hover.current);
                M(!mega);
              }}
            >
              <Menu />
              Todas las categorías
              <ChevronDown />
            </button>
            {categories.slice(0, 8).map((c) => (
              <Link onMouseEnter={() => M(false)} key={c} to={path(c)}>
                {c}
              </Link>
            ))}
            {links}
          </div>
          {mega && (
            <div className="mega">
              <div className="wrap">
                {categories.map((c) => (
                  <div key={c}>
                    <Link to={path(c)}>{c}</Link>
                    {groups[c].map((a) => (
                      <Link key={a} to={path(c, a)}>
                        {a}
                      </Link>
                    ))}
                  </div>
                ))}
                <Link to="/ofertas">
                  <img src="/img/b1.webp" alt="Ofertas gaming" />
                </Link>
              </div>
            </div>
          )}
        </nav>
      </header>
      <div className="bottom mobile">
        <Link to="/">
          <House />
          Inicio
        </Link>
        <button onClick={menu}>
          <LayoutGrid />
          Categorías
        </button>
        <Link to="/favoritos">
          <Heart />
          Favoritos
        </Link>
        <Link to="/carrito">
          <ShoppingCart />
          Carrito ({count})
        </Link>
        <Link to="/cuenta">
          <UserRound />
          Mi cuenta
        </Link>
      </div>
      {s.panel === "menu" && (
        <Modal title="Categorías" close={() => s.patch({ panel: "" })}>
          <div className="stack">
            <Link to="/catalogo">Todos los productos</Link>
            {categories.map((c) => (
              <details key={c}>
                <summary>{c}</summary>
                <Link to={path(c)}>Todo en {c}</Link>
                {groups[c].map((a) => (
                  <Link key={a} to={path(c, a)}>
                    {a}
                  </Link>
                ))}
              </details>
            ))}
            {links}
            <Link to="/comparar">Comparador</Link>
            <Link to="/seguimiento">Seguimiento de pedidos</Link>
            <Link to="/contacto">Contacto</Link>
          </div>
        </Modal>
      )}
    </>
  );
}
