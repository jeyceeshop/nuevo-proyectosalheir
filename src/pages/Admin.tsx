import { useState } from "react";
import { Link } from "react-router-dom";
import Papa from "papaparse";
import { useShop } from "../state/store";
import { Logo, Modal } from "../components/common";
import { Receipt } from "./Checkout";
import { categories, groups, img } from "../data/catalog";
import catalog from "../data/catalog";
import { stages, delivery, payments } from "../config/shop";
import { search, valid } from "../services/catalog";
import { synchronize, stockOf } from "../services/inventory";
import { round, stamp, usd, uniq } from "../utils";
import type { Product, Fields } from "../types";
function Products({ inventory }: { inventory: boolean }) {
  const s = useShop(),
    [q, Q] = useState(""),
    [edit, E] = useState<Product>(),
    [wh, W] = useState(""),
    [limit, L] = useState(20);
  const list = s.products.filter(
    (p) =>
      search(p, q) &&
      (!wh ||
        p.warehouse === wh ||
        (wh === "Alertas" && p.stock <= 3) ||
        (wh === "Agotado" && !p.stock)),
  );
  function commit(products: Product[], label: string) {
    if (
      !products.length ||
      !products.every(valid) ||
      uniq(products.map((p) => p.sku)).length !== products.length ||
      uniq(products.map((p) => p.id)).length !== products.length
    )
      return s.notify("Revisa los precios, SKU y existencias");
    if (
      products.some(
        (p) =>
          p.stock <
          s.cart.filter((x) => x.id === p.id).reduce((a, x) => a + x.qty, 0),
      )
    )
      return s.notify("Hay unidades reservadas en el carrito");
    s.patch({ products, moves: [stamp() + " · " + label, ...s.moves] });
    E(undefined);
    s.notify("Catálogo actualizado");
  }
  function create(p?: Product) {
    const id = "ALH-" + Date.now();
    E({
      ...(p || catalog[0]),
      id,
      sku: id,
      mpn: p?.mpn || id,
      description: p?.description || "",
      specs: p?.specs || {},
      tags: p?.tags || [],
      related: p?.related || [],
      brand: p?.brand || "",
      stock: p?.stock ?? 1,
      price: p?.price ?? 0,
      name: p ? p.name + " (copia)" : "",
      old: undefined,
      date: new Date().toISOString().slice(0, 10),
    });
  }
  function changeFamily(product: Product, category: string, sub: string) {
    const match = catalog.find(
      (x) => x.category === category && x.sub === sub,
    )!;
    E({
      ...product,
      category,
      sub,
      images: match.images,
      variants: match.variants,
      specs: {},
      tags: [sub],
      related: match.related.filter((x) => x !== product.id),
    });
  }
  function download() {
    const csv = Papa.unparse(
      s.products.map(
        ({ sku, name, price, stock, brand, category, sub, mpn, images }) => ({
          sku,
          name,
          price,
          stock,
          brand,
          category,
          sub,
          mpn,
          image: images[0],
        }),
      ),
      { escapeFormulae: true },
    );
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    a.download = "alheir.csv";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  async function upload(f: File) {
    const { data, errors } = Papa.parse<Fields>(await f.text(), {
      header: true,
      skipEmptyLines: true,
    });
    const next = [...s.products];
    try {
      if (
        errors.length ||
        !data.length ||
        uniq(data.map((r) => r.sku)).length !== data.length
      )
        throw Error();
      for (const r of data) {
        const i = next.findIndex((p) => p.sku === r.sku);
        if (
          !r.name ||
          !r.brand ||
          !groups[r.category]?.includes(r.sub) ||
          !r.stock ||
          !/^ALH-[\w-]+$/.test(r.sku) ||
          !/^\/img\/(?:[0-9]|[1-5]\d|6[0-3])\.webp$|^\/img\/64\.svg$/.test(
            r.image,
          )
        )
          throw Error();
        const match = catalog.find(
          (p) => p.category === r.category && p.sub === r.sub,
        )!;
        const base =
          next[i]?.category === r.category && next[i]?.sub === r.sub
            ? next[i]
            : {
                ...match,
                description: r.name,
                specs: {},
                short: r.name,
                tags: [r.sub],
                images: [r.image],
                old: undefined,
              };
        const p = stockOf(
          {
            ...base,
            id: next[i]?.id || r.sku,
            sku: r.sku,
            mpn: r.mpn,
            name: r.name,
            brand: r.brand,
            category: r.category,
            sub: r.sub,
            price: +r.price,
            old: base.old && base.old > +r.price ? base.old : undefined,
            images: [r.image, ...base.images.slice(1)],
          },
          +r.stock,
        );
        if (next[i]?.stock === p.stock) p.inventory = next[i].inventory;
        next[i < 0 ? next.length : i] = p;
      }
      commit(next, "Importación CSV");
    } catch {
      s.notify("CSV inválido. Usa el formato exportado.");
    }
  }
  return (
    <>
      <div className="row flex-wrap">
        <input
          className="grow"
          placeholder="Buscar producto o SKU"
          value={q}
          onChange={(e) => Q(e.target.value)}
        />
        <select value={wh} onChange={(e) => W(e.target.value)}>
          {["", "Propia", "Externa", "Alertas", "Agotado"].map((x) => (
            <option value={x} key={x}>
              {x || "Todo el inventario"}
            </option>
          ))}
        </select>
        <button className="btn" onClick={() => create()}>
          Crear producto
        </button>
        <button onClick={download}>Exportar CSV</button>
        <label>
          Importar CSV
          <input
            type="file"
            accept=".csv"
            onChange={(e) => {
              if (e.target.files?.[0]) upload(e.target.files[0]);
              e.target.value = "";
            }}
          />
        </label>
      </div>
      {inventory && (
        <details>
          <summary>Movimientos</summary>
          {s.moves.length
            ? s.moves.map((x, i) => <p key={i}>{x}</p>)
            : "Sin movimientos locales"}
        </details>
      )}
      <p>
        {list.length} productos · {uniq(list.map((p) => p.brand)).length} marcas
      </p>
      <div className="scroll">
        <table>
          <tbody>
            {list.slice(0, limit).map((p) => (
              <tr key={p.id}>
                <td>
                  {p.name}
                  <small>
                    {p.sku} · {p.category}
                  </small>
                </td>
                <td>{usd(p.price)}</td>
                <td>
                  {p.stock} · {p.warehouse}
                </td>
                <td>
                  <div className="row">
                    <button className="link" onClick={() => E(p)}>
                      Editar
                    </button>
                    <button onClick={() => create(p)}>Duplicar</button>
                    <button
                      onClick={() => {
                        if ([...s.cart, ...s.quote].some((x) => x.id === p.id))
                          return s.notify(
                            "Retira primero del carrito o cotización",
                          );
                        if (confirm("¿Eliminar " + p.name + "?"))
                          commit(
                            s.products.filter((x) => x.id !== p.id),
                            "Baja " + p.sku,
                          );
                      }}
                    >
                      Eliminar
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {limit < list.length && (
        <button className="link" onClick={() => L(limit + 20)}>
          Mostrar más
        </button>
      )}
      {edit && (
        <Modal title="Ficha de producto" close={() => E(undefined)}>
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault();
              const p = stockOf(
                {
                  ...edit,
                  short: edit.name,
                  old: edit.old && edit.old > edit.price ? edit.old : undefined,
                },
                edit.stock,
              );
              commit(
                [p, ...s.products.filter((x) => x.id !== p.id)],
                p.sku + " · " + p.stock + " uds.",
              );
            }}
          >
            {Object.entries({
              name: "Nombre",
              brand: "Marca",
              mpn: "MPN",
              price: "Precio",
              old: "Precio anterior",
              stock: "Existencias",
              description: "Descripción",
            } as const).map(([k, t]) => {
              const number = ["price", "old", "stock"].includes(k);
              return (
                <label key={k}>
                  {t}
                  <input
                    type={number ? "number" : "text"}
                    step={k === "stock" ? 1 : 0.01}
                    min={k === "stock" ? 0 : 0.01}
                    required={k !== "old"}
                    value={String(edit[k as keyof Product] ?? "")}
                    onChange={(e) =>
                      E({
                        ...edit,
                        [k]: number ? +e.target.value : e.target.value,
                      })
                    }
                  />
                </label>
              );
            })}
            <label>
              Categoría
              <select
                value={edit.category}
                onChange={(e) =>
                  changeFamily(edit, e.target.value, groups[e.target.value][0])
                }
              >
                {categories.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </label>
            <label>
              Subcategoría
              <select
                value={edit.sub}
                onChange={(e) =>
                  changeFamily(edit, edit.category, e.target.value)
                }
              >
                {groups[edit.category].map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </label>
            <details>
              <summary>Especificaciones técnicas</summary>
              {Object.keys(
                catalog.find(
                  (x) => x.category === edit.category && x.sub === edit.sub,
                )?.specs || {},
              ).map((k) => (
                <label key={k}>
                  {k}
                  <input
                    value={edit.specs[k] || ""}
                    onChange={(e) =>
                      E({
                        ...edit,
                        specs: { ...edit.specs, [k]: e.target.value },
                      })
                    }
                  />
                </label>
              ))}
            </details>
            <label>
              Bodega
              <select
                value={edit.warehouse}
                onChange={(e) => E({ ...edit, warehouse: e.target.value })}
              >
                <option>Propia</option>
                <option>Externa</option>
              </select>
            </label>
            <label>
              Imagen
              <select
                value={edit.images[0]}
                onChange={(e) => E({ ...edit, images: [e.target.value] })}
              >
                {Array.from({ length: 65 }, (_, i) => (
                  <option key={i}>{img(i)}</option>
                ))}
              </select>
            </label>
            <img width="90" src={edit.images[0]} alt="Vista previa" />
            <label>
              <input
                type="checkbox"
                checked={!!edit.featured}
                onChange={(e) => E({ ...edit, featured: e.target.checked })}
              />{" "}
              Destacar en ofertas
            </label>
            <button className="btn">Guardar producto</button>
          </form>
        </Modal>
      )}
    </>
  );
}
function Integration() {
  const s = useShop(),
    [cat, C] = useState(categories[0]),
    factor = s.factors[cat] ?? 1.24;
  const list = catalog
    .filter(
      (p) =>
        p.category === cat &&
        p.warehouse === "Externa" &&
        s.products.some((x) => x.id === p.id),
    )
    .map((p) => ({ ...p, price: round(p.price / 1.24) }));
  return (
    <>
      <p>Intcomex · Conexión simulada sin acceso al proveedor</p>
      <select value={cat} onChange={(e) => C(e.target.value)}>
        {categories.map((c) => (
          <option key={c}>{c}</option>
        ))}
      </select>
      <label>
        Multiplicador comercial
        <input
          type="number"
          min={1}
          step=".01"
          value={factor || ""}
          onChange={(e) =>
            s.patch({ factors: { ...s.factors, [cat]: +e.target.value } })
          }
        />
      </label>
      <button
        className="btn"
        onClick={() => {
          try {
            const result = synchronize(list, factor);
            s.patch({
              products: s.products.map((p) => {
                const price = result.find((x) => x.id === p.id)?.price;
                return price ? { ...p, price, old: undefined } : p;
              }),
              logs: [
                stamp() +
                  " · " +
                  cat +
                  " · " +
                  result.length +
                  " precios actualizados",
                ...s.logs,
              ],
            });
            s.notify("Sincronización simulada completa");
          } catch {
            s.patch({
              logs: [stamp() + " · Error de catálogo o precio", ...s.logs],
            });
            s.notify("Datos inválidos. Catálogo intacto");
          }
        }}
      >
        Sincronizar precios
      </button>
      <div className="scroll">
        <table>
          <thead>
            <tr>
              {["SKU", "Costo", "Margen", "Venta", "Stock"].map((k) => (
                <th key={k}>{k}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {list.map((p) => (
              <tr key={p.id}>
                <td>{p.sku}</td>
                <td>{usd(p.price)}</td>
                <td>{factor ? round(100 - 100 / factor) : 0}%</td>
                <td>{usd(p.price * factor)}</td>
                <td>{p.stock}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <h3>Historial</h3>
      {s.logs.map((x, i) => (
        <p key={i}>{x}</p>
      ))}
      <p>Ejemplo de error · Respuesta vacía descartada</p>
    </>
  );
}
function Config({ marketing }: { marketing: boolean }) {
  const s = useShop(),
    [settings, F] = useState(s.settings),
    [banners, B] = useState(s.banners);
  const benefits = ["Entrega", "Pago", "Atención", "Garantía"];
  return (
    <>
      {marketing && (
        <>
          <h3>Cupones</h3>
          <form
            className="row flex-wrap"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              s.patch({
                coupons: {
                  ...s.coupons,
                  [String(f.get("code")).toUpperCase()]: Number(
                    f.get("percent"),
                  ),
                },
              });
            }}
          >
            <input
              required
              name="code"
              pattern="[A-Za-z0-9]{3,20}"
              placeholder="Código"
            />
            <input
              required
              name="percent"
              type="number"
              min="1"
              max="99"
              placeholder="Descuento %"
            />
            <button className="btn">Crear cupón</button>
          </form>
          {Object.entries(s.coupons).map(([c, n]) => (
            <span key={c}>
              {c} · {n}%
            </span>
          ))}
          <p>
            En Productos → Editar, establece el precio anterior y marca las
            promociones destacadas.
          </p>
        </>
      )}
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          if (!banners.some((b) => b.active))
            return s.notify("Activa al menos un banner");
          s.patch({ settings, banners });
          s.notify("Cambios guardados");
        }}
      >
        {marketing &&
          banners.map((b, i) => (
            <div key={i} className="box form">
              <h3 className="wide">Campaña {i + 1}</h3>
              {(["title", "cta", "tag"] as const).map((k, j) => (
                <label key={k}>
                  {["Título", "Botón", "Etiqueta"][j]}
                  <input
                    required
                    value={b[k]}
                    onChange={(e) =>
                      B(
                        banners.map((x) =>
                          x === b ? { ...x, [k]: e.target.value } : x,
                        ),
                      )
                    }
                  />
                </label>
              ))}
              <label>
                Imagen
                <select
                  value={b.img}
                  onChange={(e) =>
                    B(
                      banners.map((x) =>
                        x === b ? { ...x, img: e.target.value } : x,
                      ),
                    )
                  }
                >
                  {["hero", "b1", "b2", "b3", "b4"].map((n) => (
                    <option key={n}>{"/img/" + n + ".webp"}</option>
                  ))}
                </select>
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={b.active}
                  onChange={() =>
                    B(
                      banners.map((x) =>
                        x === b ? { ...x, active: !b.active } : x,
                      ),
                    )
                  }
                />{" "}
                Activa
              </label>
            </div>
          ))}
        {Object.keys(settings)
          .filter((k) => benefits.includes(k) === marketing)
          .map((k) =>
            k === "Logo" ? (
              <label key={k}>
                Logo PNG o WebP
                <input
                  type="file"
                  accept="image/png,image/webp"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (
                      !file ||
                      file.size > 200000 ||
                      !["image/png", "image/webp"].includes(file.type)
                    )
                      return s.notify("Usa PNG o WebP de hasta 200 KB");
                    const r = new FileReader();
                    r.onload = () => F({ ...settings, Logo: String(r.result) });
                    r.readAsDataURL(file);
                  }}
                />
              </label>
            ) : (
              <label key={k}>
                {k === "Impuesto" ? "ITBMS (%)" : k}
                <input
                  required={["Empresa", "Impuesto", "Envío"].includes(k)}
                  min="0"
                  max="100"
                  step=".01"
                  type={
                    k === "Color"
                      ? "color"
                      : ["Impuesto", "Envío"].includes(k)
                        ? "number"
                        : k === "Correo"
                          ? "email"
                          : "text"
                  }
                  value={settings[k]}
                  onChange={(e) => F({ ...settings, [k]: e.target.value })}
                />
              </label>
            ),
          )}
        <button className="btn">Guardar cambios</button>
      </form>
      {!marketing &&
        (["delivery", "payments"] as const).map((key, i) => (
          <div className="stack" key={key}>
            <h3>{i ? "Pagos" : "Entrega"} · guardado automático</h3>
            {(i ? payments : delivery).map((k) => (
              <label key={k}>
                <input
                  type="checkbox"
                  checked={s[key].includes(k)}
                  onChange={() => {
                    const next = s[key].includes(k)
                      ? s[key].filter((x) => x !== k)
                      : [...s[key], k];
                    if (
                      next.length &&
                      (!i || next.some((k) => k !== payments[3]))
                    )
                      s.patch({ [key]: next });
                    else s.notify("Conserva una opción válida para entrega");
                  }}
                />
                {k}
              </label>
            ))}
          </div>
        ))}
    </>
  );
}
const tabs = [
  "Resumen",
  "Productos",
  "Pedidos",
  "Clientes",
  "Marketing",
  "Inventario",
  "Intcomex",
  "Configuración",
];
export default function Admin() {
  const s = useShop(),
    [tab, T] = useState(0),
    [filter, F] = useState("");
  const clients = [
    ...new Map(
      [...s.users, ...s.orders.map((o) => o.customer)].map((x) => [
        x.Correo,
        x,
      ]),
    ).values(),
  ];
  const sales = s.orders.flatMap((t) => t.items),
    rank = uniq(sales.map((x) => x.name))
      .map((name) => ({
        name,
        n: sales.filter((x) => x.name === name).reduce((a, x) => a + x.qty, 0),
      }))
      .sort((a, b) => b.n - a.n);
  return (
    <div className="admin">
      <aside>
        <Logo />
        {tabs.map((k, i) => (
          <button aria-pressed={tab === i} key={k} onClick={() => T(i)}>
            {k}
          </button>
        ))}
        <Link to="/">Volver a la tienda</Link>
        <button
          onClick={() => {
            if (
              confirm(
                "¿Restaurar toda la demostración? Se perderán los cambios locales.",
              )
            ) {
              s.reset();
              T(0);
              s.notify("Datos restaurados");
            }
          }}
        >
          Restaurar datos
        </button>
      </aside>
      <main className="stack" key={tab}>
        <small>
          ADMINISTRACIÓN DEMO · Acceso local sin autenticación segura
        </small>
        <h1>{tabs[tab]}</h1>
        {tab === 0 ? (
          <>
            <div className="metrics">
              {Object.entries({
                Ingresos: usd(s.orders.reduce((a, x) => a + x.totals.total, 0)),
                Pedidos: s.orders.length,
                Clientes: clients.length,
                Productos: s.products.length,
              }).map(([k, v]) => (
                <div className="box" key={k}>
                  {k}
                  <h2>{v}</h2>
                </div>
              ))}
            </div>
            <div className="box stack">
              <h2>Ventas simuladas · Más vendidos</h2>
              {rank.slice(0, 6).map((x) => (
                <div key={x.name}>
                  {x.name} · {x.n} uds.
                  <div
                    className="bar"
                    style={{ width: (100 * x.n) / rank[0].n + "%" }}
                  />
                </div>
              ))}
            </div>
            <h3>Alertas de inventario</h3>
            {s.products
              .filter((p) => p.stock <= 3)
              .slice(0, 6)
              .map((p) => (
                <button key={p.id} onClick={() => T(5)}>
                  {p.sku} · {p.name} · {p.stock} uds.
                </button>
              ))}
          </>
        ) : tab === 1 || tab === 5 ? (
          <Products inventory={tab === 5} />
        ) : tab === 6 ? (
          <Integration />
        ) : tab === 4 || tab === 7 ? (
          <Config marketing={tab === 4} />
        ) : tab === 2 ? (
          <>
            <select value={filter} onChange={(e) => F(e.target.value)}>
              <option value="">Todos los estados</option>
              {stages.map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
            {s.orders
              .filter((t) => !filter || filter === stages[t.stage])
              .map((t) => (
                <details key={t.id}>
                  <summary>
                    {t.id} · {stages[t.stage]} · {usd(t.totals.total)}
                  </summary>
                  <select
                    aria-label="Estado"
                    value={t.stage}
                    onChange={(e) =>
                      s.patch({
                        orders: s.orders.map((o) =>
                          o === t ? { ...o, stage: +e.target.value } : o,
                        ),
                      })
                    }
                  >
                    {stages.map((k, i) => (
                      <option value={i} key={k}>
                        {k}
                      </option>
                    ))}
                  </select>
                  <Receipt t={t} />
                </details>
              ))}
          </>
        ) : (
          clients.map((c) => (
            <details key={c.Correo}>
              <summary>
                {c.Nombre} {c.Apellido} · {c.Tipo || "Persona natural"}
              </summary>
              <p>
                {c.Correo} · {c.Teléfono}
              </p>
              {s.orders
                .filter((t) => t.customer.Correo === c.Correo)
                .map((t) => (
                  <Receipt key={t.id} t={t} />
                ))}
            </details>
          ))
        )}
      </main>
    </div>
  );
}
