import { CentavoSettings } from "../components/Centavo";
import { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import Papa from "papaparse";
import { YappyReview, YappySettings } from "../components/Yappy";
import { Team } from "../components/Team";
import { can, fullAccess, type Staff } from "../services/permissions";
import { Access } from "../components/Access";
import { api, issue, ApiError } from "../services/api";
import { useShop, refresh, logout } from "../state/store";
import { Logo, Modal } from "../components/common";
import { Receipt } from "./Checkout";
import { categories, groups, img } from "../data/catalog";
import catalog from "../data/catalog";
import { stages, delivery, payments } from "../config/shop";
import { productImage, search, valid } from "../services/catalog";
import { stockOf } from "../services/inventory";
import { usd, uniq } from "../utils";
import type { Product, Fields, Office, Ticket, ShopConfig } from "../types";
import {
  Menu,
  X,
  ShieldCheck,
  LayoutDashboard,
  Package,
  Users,
  Settings,
  ShoppingBag,
  Warehouse,
  Megaphone,
  LogOut,
  ArrowUpRight,
  RefreshCw,
  FileText,
  Inbox,
  ChevronRight,
  ArrowRight,
  Wallet,
  AlertTriangle,
  CircleCheck,
  Clock3,
} from "lucide-react";
type Save = (
  action: string,
  data: Record<string, unknown>,
  notice?: string,
) => Promise<boolean>;
type PanelProps = { save: Save; office: Office };
function Products({
  inventory,
  office,
  save,
}: PanelProps & { inventory: boolean }) {
  const s = useShop(),
    [q, Q] = useState(""),
    [edit, E] = useState<Product>(),
    [wh, W] = useState(""),
    [limit, L] = useState(20);
  const editable = can(office.staff, "products");
  const list = s.products.filter(
    (p) =>
      search(p, q) &&
      (!wh ||
        p.warehouse === wh ||
        (wh === "Alertas" && p.stock <= 3) ||
        (wh === "Agotado" && !p.stock)),
  );
  async function commit(products: Product[]) {
    if (
      !products.length ||
      !products.every(valid) ||
      uniq(products.map((p) => p.sku)).length !== products.length ||
      uniq(products.map((p) => p.id)).length !== products.length
    )
      return s.notify("Revisa los precios, SKU y existencias");
    if (await save("catalog", { products }, "Catálogo actualizado"))
      E(undefined);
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
      featured: p?.featured ?? false,
      variants: p?.variants ?? [],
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
          !productImage(r.image)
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
      await commit(next);
    } catch {
      s.notify("CSV inválido. Usa el formato exportado.");
    }
  }
  return (
    <>
      <div className="row flex-wrap catalogTools">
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
        {editable && (
          <>
            {" "}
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
          </>
        )}
      </div>
      {inventory && (
        <details>
          <summary>Movimientos</summary>
          {office.moves.length
            ? office.moves.map((x, i) => <p key={i}>{x}</p>)
            : "Sin movimientos"}
        </details>
      )}
      <p>
        {list.length} productos · {uniq(list.map((p) => p.brand)).length} marcas
      </p>
      <div className="scroll inventoryTable">
        <table>
          <thead>
            <tr>
              <th>Producto</th>
              <th>Precio</th>
              <th>Stock y bodega</th>
              {editable && <th>Acciones</th>}
            </tr>
          </thead>
          <tbody>
            {list.slice(0, limit).map((p) => (
              <tr key={p.id}>
                <td>
                  <div className="row">
                    <img width="48" height="48" alt="" src={p.images[0]} />
                    <div>
                      {p.name}
                      <small>
                        {p.sku} · {p.category}
                      </small>
                    </div>
                  </div>
                </td>
                <td>{usd(p.price)}</td>
                <td>
                  <span className={p.stock <= 3 ? "badge warn" : "badge"}>
                    {p.stock} {p.stock === 1 ? "ud." : "uds."}
                  </span>{" "}
                  · {p.warehouse}
                </td>
                {editable && (
                  <td>
                    <div className="row">
                      <button className="link" onClick={() => E(p)}>
                        Editar
                      </button>
                      <button onClick={() => create(p)}>Duplicar</button>
                      <button
                        onClick={() => {
                          if (
                            [...s.cart, ...s.quote].some((x) => x.id === p.id)
                          )
                            return s.notify(
                              "Retira primero del carrito o cotización",
                            );
                          if (confirm("¿Eliminar " + p.name + "?"))
                            commit(s.products.filter((x) => x.id !== p.id));
                        }}
                      >
                        Eliminar
                      </button>
                    </div>
                  </td>
                )}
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
              const custom = String(
                new FormData(e.currentTarget).get("customPhoto") || "",
              ).trim();
              if (custom && !productImage(custom))
                return s.notify("Usa una URL pública de imagen con HTTPS");
              const p = stockOf(
                {
                  ...edit,
                  images: custom ? [custom] : edit.images,
                  short: edit.name,
                  old: edit.old && edit.old > edit.price ? edit.old : undefined,
                },
                edit.stock,
              );
              commit([p, ...s.products.filter((x) => x.id !== p.id)]);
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
                {edit.images[0].startsWith("https://") && (
                  <option value={edit.images[0]}>Foto personalizada</option>
                )}
                {Array.from({ length: 65 }, (_, i) => (
                  <option key={i}>{img(i)}</option>
                ))}
              </select>
            </label>
            <label>
              URL de foto personalizada (opcional)
              <input
                type="url"
                name="customPhoto"
                placeholder="https://…"
                maxLength={1024}
                key={edit.images[0]}
                defaultValue={
                  edit.images[0].startsWith("https://") ? edit.images[0] : ""
                }
              />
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
function Config({
  marketing,
  office,
  save,
}: PanelProps & { marketing: boolean }) {
  const s = useShop(),
    [settings, F] = useState(s.settings),
    [banners, B] = useState(s.banners);
  function apply(
    values: Partial<ShopConfig & { coupons: Record<string, number> }>,
  ) {
    return save("config", {
      area: marketing ? "marketing" : "settings",
      config: {
        settings: s.settings,
        banners: s.banners,
        delivery: s.delivery,
        payments: s.payments,
        coupons: office.coupons,
        ...values,
      },
    });
  }
  const benefits = ["Entrega", "Pago", "Atención", "Garantía"];
  return (
    <>
      {!marketing && (
        <div className="deskBox row between flex-wrap">
          <h3>Base de datos</h3>
          <span className="badge">{office.database} · Conectada</span>
        </div>
      )}
      {!marketing &&
        (office.centavo && office.staff.owner ? (
          <CentavoSettings />
        ) : (
          <YappySettings
            offered={s.payments.includes("Yappy")}
            enabled={s.yappyEnabled || !!s.yappyButton}
            environment={s.yappyButton}
          />
        ))}
      {marketing && (
        <>
          <h3>Cupones</h3>
          <form
            className="row flex-wrap"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              apply({
                coupons: {
                  ...office.coupons,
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
          {Object.entries(office.coupons).map(([c, n]) => (
            <div className="row between box" key={c}>
              <b>
                {c} · {n}%
              </b>
              <button
                className="link"
                onClick={() => {
                  if (confirm("¿Retirar " + c + "?")) {
                    const coupons = { ...office.coupons };
                    delete coupons[c];
                    void apply({ coupons });
                  }
                }}
              >
                Retirar
              </button>
            </div>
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
          void apply({ settings, banners });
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
                      apply({ [key]: next });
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
const sections = [
  ["Resumen", LayoutDashboard],
  ["Productos", Package],
  ["Pedidos", ShoppingBag],
  ["Cotizaciones", FileText],
  ["Clientes", Users],
  ["Inventario", Warehouse],
  ["Marketing", Megaphone],
  ["Consultas", Inbox],
  ["Configuración", Settings],
  ["Equipo", ShieldCheck],
] as const;
type Tab = (typeof sections)[number][0];
function visible(person: Staff, tab: Tab) {
  if (tab === "Resumen") return true;
  if (tab === "Equipo") return fullAccess(person);
  const allowed = {
    Productos: "products",
    Pedidos: "orders",
    Cotizaciones: "quotes",
    Clientes: "customers",
    Inventario: "inventory",
    Marketing: "marketing",
    Consultas: "inbox",
    Configuración: "settings",
  } as const;
  return can(person, allowed[tab]);
}
function customers(office: Office) {
  return [
    ...new Map(
      [
        ...office.orders.map((t) => t.customer),
        ...office.quotes.map((t) => t.customer),
        ...office.users,
      ].map((c) => [c.Correo, c]),
    ).values(),
  ];
}
function Overview({ office, go }: { office: Office; go: (tab: Tab) => void }) {
  const { products } = useShop();
  const { orders, quotes, inbox } = office;
  if (!fullAccess(office.staff))
    return (
      <>
        <section className="deskBox stack">
          <h2>{office.staff.name}</h2>
          <p>{office.staff.department}</p>
          {office.finance && (
            <div className="stat">
              <span>Pagos confirmados</span>
              <strong>{usd(office.finance.total)}</strong>
              <small>Pedidos pagados · {office.finance.count}</small>
            </div>
          )}
          <div className="staffLinks">
            {sections
              .filter(
                ([tab]) => tab !== "Resumen" && visible(office.staff, tab),
              )
              .map(([tab, Icon]) => (
                <button key={tab} className="deskItem" onClick={() => go(tab)}>
                  <Icon />
                  {tab}
                  <ChevronRight />
                </button>
              ))}
          </div>
          {!office.staff.permissions.length && (
            <p>Pide al propietario que asigne los permisos de tu cuenta.</p>
          )}
        </section>
      </>
    );
  const paid = orders.filter((t) => t.stage >= 1),
    pending = orders.filter((t) => !t.cancelled && t.stage === 0).length;
  const alerts = products
    .filter((p) => p.stock <= 3)
    .sort((a, b) => a.stock - b.stock);
  const metrics = [
    [
      "Pagos confirmados",
      usd(paid.reduce((n, t) => n + t.totals.total, 0)),
      Wallet,
      paid.length === 1 ? "1 pedido pagado" : paid.length + " pedidos pagados",
      "Pedidos",
    ],
    [
      "Pedidos",
      orders.length,
      ShoppingBag,
      pending + " por confirmar",
      "Pedidos",
    ],
    [
      "Clientes",
      customers(office).length,
      Users,
      quotes.length === 1 ? "1 cotización" : quotes.length + " cotizaciones",
      "Clientes",
    ],
    [
      "Productos",
      products.length,
      Package,
      alerts.length + " con stock bajo",
      "Inventario",
    ],
  ] as const;
  return (
    <>
      <div className="metrics">
        {metrics.map(([title, value, Icon, desc, tab]) => (
          <button className="stat" key={title} onClick={() => go(tab)}>
            <span className="row between">
              {title}
              <Icon />
            </span>
            <strong>{value}</strong>
            <small>{desc}</small>
          </button>
        ))}
      </div>
      <div className="deskColumns">
        <section className="deskBox">
          <div className="row between">
            <h2>Pedidos recientes</h2>
            <button className="link" onClick={() => go("Pedidos")}>
              Ver todos <ArrowRight />
            </button>
          </div>
          {orders.slice(0, 5).map((t) => (
            <button
              key={t.id}
              className="deskItem"
              onClick={() => go("Pedidos")}
            >
              <div className="grow">
                {t.customer.Nombre} {t.customer.Apellido}
                <small>{t.date}</small>
              </div>
              <span className={t.stage ? "badge" : "badge warn"}>
                {t.cancelled ? "Cancelado" : stages[t.stage]}
              </span>
              <b>{usd(t.totals.total)}</b>
            </button>
          ))}
          {!orders.length && (
            <div className="deskEmpty">
              <ShoppingBag />
              <h3>Aún no hay pedidos</h3>
              <p>Aquí verás las compras que entren por la tienda.</p>
            </div>
          )}
        </section>
        <section className="deskBox">
          <h2>Por atender</h2>
          {(
            [
              [Clock3, "Pagos pendientes", pending, "Pedidos"],
              [AlertTriangle, "Existencias bajas", alerts.length, "Inventario"],
              [
                Inbox,
                "Consultas abiertas",
                inbox.filter((x) => !x.closed).length,
                "Consultas",
              ],
              [
                FileText,
                "Cotizaciones recibidas",
                quotes.length,
                "Cotizaciones",
              ],
            ] as const
          ).map(([Icon, k, v, tab]) => (
            <button className="deskItem" key={k} onClick={() => go(tab)}>
              <Icon />
              <span className="grow">{k}</span>
              <b>{v}</b>
              <ChevronRight />
            </button>
          ))}
        </section>
      </div>
      <div className="deskColumns">
        <section className="deskBox">
          <div className="row between">
            <h2>Estado del inventario</h2>
            <button className="link" onClick={() => go("Inventario")}>
              Gestionar <ArrowRight />
            </button>
          </div>
          {(
            [
              ["Disponible", products.length - alerts.length],
              ["Últimas unidades", alerts.filter((p) => p.stock).length],
              ["Agotado", alerts.filter((p) => !p.stock).length],
            ] as const
          ).map(([k, n]) => (
            <div className="meter" key={k}>
              <div className="row between">
                {k}
                <b>{n}</b>
              </div>
              <div>
                <span style={{ width: (n * 100) / products.length + "%" }} />
              </div>
            </div>
          ))}
        </section>
        <section className="deskBox">
          <h2>Más vendidos</h2>
          {bestSellers(paid).map(([name, n]) => (
            <div key={name} className="deskItem">
              <span className="grow">{name}</span>
              <b>
                {n} {n === 1 ? "ud." : "uds."}
              </b>
            </div>
          ))}
          {!paid.length && (
            <p className="deskHint">
              Cuando confirmes un pago, aquí aparecerán los productos vendidos.
            </p>
          )}
        </section>
      </div>
    </>
  );
}
function bestSellers(tickets: Ticket[]) {
  const units = new Map<string, number>();
  for (const row of tickets.flatMap((t) => t.items))
    units.set(row.name, (units.get(row.name) || 0) + row.qty);
  return [...units].sort((a, b) => b[1] - a[1]).slice(0, 4);
}
function Documents({ office, save, quotes }: { quotes: boolean } & PanelProps) {
  const [filter, setFilter] = useState(""),
    [q, setQ] = useState("");
  const list = (quotes ? office.quotes : office.orders).filter(
    (t) =>
      (!filter || filter === (t.cancelled ? "Cancelado" : stages[t.stage])) &&
      [t.id, ...Object.values(t.customer)]
        .join(" ")
        .toLowerCase()
        .includes(q.trim().toLowerCase()),
  );
  return (
    <>
      <div className="row flex-wrap catalogTools">
        <input
          className="grow"
          placeholder="Número, cliente o correo"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        {!quotes && (
          <select
            aria-label="Filtrar estado"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          >
            <option value="">Todos los estados</option>
            {[...stages, "Cancelado"].map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        )}
      </div>
      {!list.length && (
        <p className="deskBox">No hay registros para mostrar.</p>
      )}
      {list.map((t) => (
        <details key={t.id}>
          <summary>
            {t.customer.Nombre} {t.customer.Apellido} · {t.id} ·{" "}
            {quotes ? t.date : t.cancelled ? "Cancelado" : stages[t.stage]} ·{" "}
            {usd(t.totals.total)}
          </summary>
          <div className="stack">
            <div className="form">
              {Object.entries(t.customer)
                .filter(([, v]) => v)
                .map(([k, v]) => (
                  <div key={k}>
                    <small>{k}</small>
                    {v}
                  </div>
                ))}
            </div>
            <YappyReview
              ticket={t}
              save={save}
              allowed={can(office.staff, "payments")}
            />
            {!quotes && !t.cancelled && (!t.yappy || t.stage > 0) && (
              <label>
                Estado
                <select
                  value={t.stage}
                  onChange={(e) => {
                    const stage = +e.target.value;
                    if (
                      (t.stage === 0 && stage > 1) ||
                      (t.stage > 0 && stage > t.stage + 1)
                    )
                      return useShop
                        .getState()
                        .notify("Avanza un estado a la vez.");
                    if (
                      (stage !== 1 ||
                        confirm(
                          "¿Verificaste el pago de " +
                            usd(t.totals.total) +
                            "?",
                        )) &&
                      (stage >= t.stage ||
                        confirm("¿Volver al estado anterior?"))
                    )
                      void save("stage", { id: t.id, stage, before: t.stage });
                  }}
                >
                  {stages.map((k, i) => (
                    <option
                      key={k}
                      disabled={
                        (!!t.yappy && i === 0) ||
                        i > t.stage + 1 ||
                        ((i === 0 || t.stage === 0) &&
                          !can(office.staff, "payments"))
                      }
                      value={i}
                    >
                      {k}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {!quotes &&
              !t.cancelled &&
              t.stage === 0 &&
              t.yappyStatus !== "pending" && (
                <button
                  className="link cancelOrder"
                  onClick={() => {
                    if (
                      confirm(
                        t.yappy
                          ? "Comprueba en Yappy que no haya un pago recibido o en tránsito. Cancelar devuelve el stock y no reembolsa dinero. ¿Cancelar pedido?"
                          : "¿Cancelar este pedido y devolver sus unidades al inventario? Esta acción es definitiva.",
                      )
                    )
                      void save(
                        "cancel",
                        { id: t.id },
                        "Pedido cancelado e inventario actualizado",
                      );
                  }}
                >
                  Cancelar y reponer existencias
                </button>
              )}
            <Receipt t={t} />
          </div>
        </details>
      ))}
    </>
  );
}

export default function Admin() {
  const [open, setOpen] = useState(false);
  const s = useShop(),
    [office, O] = useState<Office>(),
    [selected, T] = useState<Tab>("Resumen"),
    [busy, B] = useState(false),
    [error, E] = useState(""),
    [epoch, bump] = useState(0);
  async function reload() {
    B(true);
    E("");
    try {
      O(await refresh(true));
      bump((x) => x + 1);
    } catch (err) {
      E(issue(err));
    } finally {
      B(false);
    }
  }
  useEffect(() => {
    if (s.isAdmin) void reload();
    else O(undefined);
  }, [s.isAdmin]);
  useEffect(() => {
    if (!s.isAdmin || !office) return;
    let active = true;
    const verify = async () => {
      if (document.hidden) return;
      try {
        const { id, version } = await api<{ id: string; version: number }>(
          "checkSession",
        );
        if (
          active &&
          (id !== office.staff.id || version !== office.staff.version)
        )
          window.location.reload();
      } catch {
        if (active) {
          O(undefined);
          useShop.setState({
            isAdmin: false,
            adminExpiresAt: 0,
            orders: [],
            quotes: [],
            requests: [],
          });
        }
      }
    };
    const timer = setInterval(verify, 60000);
    document.addEventListener("visibilitychange", verify);
    return () => {
      active = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", verify);
    };
  }, [s.isAdmin, office]);
  if (!s.isAdmin) return <Access admin />;
  if (!office)
    return (
      <main className="skeleton">
        <h1>Administración</h1>
        {error ? (
          <>
            <p>{error}</p>
            <button className="btn" onClick={reload}>
              Reintentar
            </button>
          </>
        ) : (
          "Cargando panel…"
        )}
      </main>
    );
  const save: Save = async (action, data, notice = "Cambios guardados") => {
    if (busy) return false;
    B(true);
    E("");
    try {
      const result = await api<{ paid?: boolean }>(action, {
        ...data,
        revision: s.revision,
      });
      if (action === "yappyVerify" && !result.paid)
        throw new Error(
          "No se encontró un abono confirmado que coincida con este pedido.",
        );
      O(await refresh(true));
      s.notify(notice);
      return true;
    } catch (err) {
      E(issue(err));
      s.notify(issue(err));
      if (err instanceof ApiError && [401, 403, 409].includes(err.status)) {
        try {
          O(await refresh(true));
          bump((x) => x + 1);
        } catch {
          O(undefined);
        }
      }
      return false;
    } finally {
      B(false);
    }
  };
  const tab = visible(office.staff, selected) ? selected : "Resumen";
  const props = { office, save };
  const clients = can(office.staff, "customers") ? customers(office) : [];
  function navigate(name: Tab) {
    T(name);
    E("");
    setOpen(false);
    window.scrollTo(0, 0);
  }
  return (
    <div className="admin">
      <aside className={open ? "expanded" : ""}>
        <Logo />
        <button
          className="sectionMenu"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          {open ? <X /> : <Menu />}
          {open ? "Cerrar" : "Menú"}
        </button>
        <small>ESPACIO DE TRABAJO</small>
        {sections
          .filter(([name]) => visible(office.staff, name))
          .map(([name, Icon]) => (
            <button
              key={name}
              aria-pressed={tab === name}
              onClick={() => navigate(name)}
            >
              <Icon />
              {name}
            </button>
          ))}
        <Link className="row adminBack" to="/">
          <ArrowUpRight />
          Ver tienda
        </Link>
        <button onClick={logout}>
          <LogOut />
          Cerrar sesión
        </button>
      </aside>
      <main>
        <div className="deskHead row between">
          <div>
            <small>ALHEIR &nbsp; / &nbsp; {office.staff.name}</small>
            <h1>{tab}</h1>
          </div>
          <div className="row">
            <button
              className="syncButton"
              disabled={busy}
              title="Actualizar panel"
              onClick={reload}
            >
              <RefreshCw />
            </button>
            <span className="avatar" title={office.staff.name}>
              {office.staff.name[0].toUpperCase()}
            </span>
          </div>
        </div>
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        <div className="stack deskContent" key={tab + epoch} inert={busy}>
          {tab === "Equipo" ? (
            <Team {...props} />
          ) : tab === "Resumen" ? (
            <Overview office={office} go={navigate} />
          ) : tab === "Productos" || tab === "Inventario" ? (
            <Products {...props} inventory={tab === "Inventario"} />
          ) : tab === "Marketing" || tab === "Configuración" ? (
            <Config {...props} marketing={tab === "Marketing"} />
          ) : tab === "Pedidos" || tab === "Cotizaciones" ? (
            <Documents {...props} quotes={tab === "Cotizaciones"} />
          ) : tab === "Consultas" ? (
            <>
              {!office.inbox.length && (
                <div className="deskBox">No hay consultas todavía.</div>
              )}
              {office.inbox.map((m) => (
                <section className="deskBox stack" key={m.id}>
                  <div className="row between">
                    <h3>{m.topic}</h3>
                    <span className={m.closed ? "badge" : "badge warn"}>
                      {m.closed ? "Resuelta" : "Pendiente"}
                    </span>
                  </div>
                  <small>
                    {m.email} · {new Date(m.date).toLocaleString("es-PA")}
                  </small>
                  <p style={{ whiteSpace: "pre-line" }}>{m.text}</p>
                  <button
                    className="link"
                    onClick={() =>
                      save("resolve", { id: m.id, closed: !m.closed })
                    }
                  >
                    <CircleCheck />
                    {m.closed ? "Reabrir" : "Marcar resuelta"}
                  </button>
                </section>
              ))}
            </>
          ) : (
            <>
              {!clients.length && (
                <div className="deskBox">Aún no hay clientes registrados.</div>
              )}
              {clients.map((c) => (
                <details key={c.Correo}>
                  <summary>
                    {c.Nombre} {c.Apellido} · {c.Correo}
                  </summary>
                  <p>
                    {c.Teléfono} · {c.Tipo || "Persona natural"}
                  </p>
                  {office.orders
                    .filter((t) => t.customer.Correo === c.Correo)
                    .map((t) => (
                      <Receipt key={t.id} t={t} />
                    ))}
                </details>
              ))}
            </>
          )}
        </div>
      </main>
    </div>
  );
}
