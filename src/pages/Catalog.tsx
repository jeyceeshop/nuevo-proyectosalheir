import { Link, useSearchParams, useLocation } from "react-router-dom";
import { useState } from "react";
import { LayoutGrid, List, SlidersHorizontal, Grid3X3, X } from "lucide-react";
import { useShop } from "../state/store";
import { uniq } from "../utils";
import { Grid, Actions, Price, Buy } from "../components/Products";
import { Page, Empty, Modal } from "../components/common";
import { filter } from "../services/catalog";
export default function Catalog() {
  const [url, set] = useSearchParams(),
    offers = useLocation().pathname === "/ofertas",
    s = useShop();
  const u = new URLSearchParams(url);
  if (offers) u.set("ofertas", "1");
  const [panel, P] = useState(false),
    mode = u.get("vista") || "";
  const result = filter(s.products, u);
  const order = u.get("orden");
  if (order)
    result.sort((a, b) =>
      order === "nuevos"
        ? b.date.localeCompare(a.date)
        : (a.price - b.price) * (order === "desc" ? -1 : 1),
    );
  const total = Math.ceil(result.length / 12),
    page = Math.min(total, Math.max(1, parseInt(u.get("pag") || "1") || 1));
  const cat = u.get("cat"),
    sub = u.get("sub"),
    base = s.products.filter(
      (p) => (!cat || p.category === cat) && (!sub || p.sub === sub),
    );
  const specs = uniq(base.flatMap((p) => Object.keys(p.specs)));
  function update(k: string, v: string) {
    const next = new URLSearchParams(u);
    if (k === "cat" || k === "sub") {
      if (k === "cat") next.delete("sub");
      next.delete("marca");
      specs.forEach((key) => next.delete(key));
    }
    if (v) next.set(k, v);
    else next.delete(k);
    if (k !== "pag") next.delete("pag");
    set(next, { replace: k === "desde" || k === "hasta" });
  }
  const filters = (
    <div className="stack filters">
      <div className="row between">
        <h3>Filtros</h3>
        <button className="link" onClick={() => set({})}>
          Limpiar filtros
        </button>
      </div>
      {Object.entries({
        cat: "Categoría",
        sub: "Subcategoría",
        marca: "Marca",
        estado: "Disponibilidad",
        bodega: "Bodega",
        ...Object.fromEntries(specs.map((k) => [k, k])),
      }).map(([k, title]) => {
        const values = uniq(
          (k === "cat"
            ? s.products
            : k === "sub"
              ? s.products.filter((p) => !cat || p.category === cat)
              : base
          ).map(
            (p) =>
              (
                ({
                  cat: p.category,
                  sub: p.sub,
                  marca: p.brand,
                  estado: p.inventory,
                  bodega: p.warehouse,
                  ...p.specs,
                }) as Record<string, string>
              )[k],
          ),
        ).sort();
        return (
          <label key={k}>
            {title}
            <select
              value={u.get(k) || ""}
              onChange={(e) => update(k, e.target.value)}
            >
              <option value="">Ver todo</option>
              {values.map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </label>
        );
      })}
      <div className="row">
        {["desde", "hasta"].map((k) => (
          <label key={k}>
            Precio {k}
            <input
              type="number"
              min="0"
              value={u.get(k) || ""}
              onChange={(e) => update(k, e.target.value)}
            />
          </label>
        ))}
      </div>
      {!offers && (
        <label>
          <input
            type="checkbox"
            checked={u.has("ofertas")}
            onChange={(e) => update("ofertas", e.target.checked ? "1" : "")}
          />{" "}
          Solo descuentos
        </label>
      )}
    </div>
  );
  return (
    <Page
      title={
        offers
          ? "Ofertas"
          : u.get("q")
            ? "Resultados para “" + u.get("q") + "”"
            : sub || cat || "Catálogo"
      }
    >
      <div className="catalog">
        <aside>{filters}</aside>
        {panel && (
          <Modal title="Personaliza tu búsqueda" close={() => P(false)}>
            {filters}
            <button className="btn mt-4" onClick={() => P(false)}>
              Ver {result.length} resultados
            </button>
          </Modal>
        )}
        <div>
          <div className="row between flex-wrap mb-4 resultsBar">
            <button className="mobile" onClick={() => P(true)}>
              <SlidersHorizontal />
              Filtros
            </button>
            <b>{result.length} resultados</b>
            <div className="row">
              <select
                aria-label="Ordenar"
                value={order || ""}
                onChange={(e) => update("orden", e.target.value)}
              >
                <option value="">Relevancia</option>
                <option value="asc">Menor precio</option>
                <option value="desc">Mayor precio</option>
                <option value="nuevos">Novedades</option>
              </select>
              {[LayoutGrid, Grid3X3, List].map((Icon, i) => (
                <button
                  key={i}
                  title={["Cuadrícula", "Compacta", "Lista"][i]}
                  aria-pressed={mode === ["", "dense", "list"][i]}
                  onClick={() => update("vista", ["", "dense", "list"][i])}
                >
                  <Icon />
                </button>
              ))}
            </div>
          </div>
          <div className="row flex-wrap mb-4">
            {Array.from(u)
              .filter(
                ([k, v]) =>
                  v &&
                  ![
                    "pag",
                    "orden",
                    "vista",
                    ...(offers ? ["ofertas"] : []),
                  ].includes(k),
              )
              .map(([k, v]) => (
                <button className="chip" key={k} onClick={() => update(k, "")}>
                  {k === "ofertas" ? "Ofertas" : v}
                  <X />
                </button>
              ))}
          </div>
          {total ? (
            <Grid
              items={result.slice((page - 1) * 12, page * 12)}
              mode={mode}
            />
          ) : (
            <Empty text="Sin resultados. Prueba otra marca o quita filtros." />
          )}
          <div className="tabs mt-5 pagination">
            {Array.from({ length: total }, (_, i) => (
              <button
                key={i}
                aria-pressed={page === i + 1}
                onClick={() => {
                  update("pag", String(i + 1));
                  window.scrollTo(0, 0);
                }}
              >
                {i + 1}
              </button>
            ))}
          </div>
        </div>
      </div>
    </Page>
  );
}
export function Collection({ compare = false }) {
  const s = useShop(),
    items = s.products.filter((p) =>
      (compare ? s.compare : s.fav).includes(p.id),
    );
  return (
    <Page title={compare ? "Comparador" : "Favoritos"}>
      {!items.length ? (
        <Empty />
      ) : !compare ? (
        <Grid items={items} />
      ) : (
        <>
          <Link to="/catalogo" className="link">
            Agregar productos · {items.length} de 4
          </Link>
          <div className="scroll">
            <table>
              <tbody>
                <tr>
                  <th>Producto</th>
                  {items.map((p) => (
                    <td key={p.id}>
                      <img width="140" alt={p.name} src={p.images[0]} />
                      <Link to={"/producto/" + p.id}>{p.name}</Link>
                      <Price p={p} />
                      <div className="row">
                        <Buy p={p} />
                        <Actions p={p} />
                      </div>
                    </td>
                  ))}
                </tr>
                {[
                  "Marca",
                  "Disponibilidad",
                  ...Object.keys(items[0].specs).filter((k) =>
                    items.every((p) => p.specs[k]),
                  ),
                ].map((k) => {
                  const values = items.map((p) =>
                    k === "Marca"
                      ? p.brand
                      : k === "Disponibilidad"
                        ? p.inventory
                        : p.specs[k],
                  );
                  return (
                    <tr
                      key={k}
                      className={uniq(values).length > 1 ? "diff" : ""}
                    >
                      <th>{k}</th>
                      {values.map((v, i) => (
                        <td key={i}>{v}</td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </Page>
  );
}
