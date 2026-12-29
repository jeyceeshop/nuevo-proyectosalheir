import {
  LockKeyhole,
  X,
  Smartphone,
  Landmark,
  CreditCard,
  Store,
  Truck,
  ShoppingBag,
} from "lucide-react";
import { PaymentWidget } from "../components/YappyButton";
import { ticket } from "../services/orders";
import { totals, change } from "../services/cart";
import "../styles/checkout.css";
import { YappyPayment } from "../components/Yappy";
import { useForm } from "react-hook-form";
import { Navigate, Link, useNavigate, useParams } from "react-router-dom";
import { useRef, useState } from "react";
import { useShop, refresh } from "../state/store";
import { api, ApiError, issue } from "../services/api";

import { useTotals } from "../hooks/useTotals";
import { contact, company, schema, Form } from "../components/Forms";
import { Page, Empty, Qty } from "../components/common";
import { Lines, Amounts } from "../components/Cart";
import { pdf } from "../services/pdf";
import {
  stages,
  payments,
  delivery,
  centProductId,
  centDelivery,
  centCheckout,
} from "../config/shop";
import { taxLabel, usd } from "../utils";
import type { Fields, Ticket } from "../types";
import geo from "../data/panama.json";
import { search } from "../services/catalog";
function requestId() {
  if (crypto.randomUUID) return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  return Array.from(
    bytes,
    (n, i) =>
      ([4, 6, 8, 10].includes(i) ? "-" : "") + n.toString(16).padStart(2, "0"),
  ).join("");
}
const cities: Record<string, Record<string, string[]>> = geo;
function paymentLink(t: Ticket) {
  const path = t.items[0]?.id === centProductId ? centCheckout : "/checkout";
  return path + "?pedido=" + t.id;
}
export function Receipt({ t, buyer = false }: { t: Ticket; buyer?: boolean }) {
  const order = !t.id.startsWith("COT");
  return (
    <section className="box stack">
      <h2>{t.id}</h2>
      <p>
        {t.date} · {t.customer["Razón social"] || t.customer.Nombre}
      </p>
      {t.cancelled ? (
        <b>Pedido cancelado</b>
      ) : (
        order && (
          <>
            <div className="stages">
              {stages.map((k, i) => (
                <span className={t.stage >= i ? "done" : ""} key={k}>
                  {k}
                </span>
              ))}
            </div>
            <b>
              {stages[t.stage]} · {t.customer.Pago}
            </b>
            <p>
              {t.customer.Entrega}
              {t.customer.Entrega !== centDelivery && " · Fecha por confirmar"}
            </p>
          </>
        )
      )}
      {t.items.map((x) => (
        <div className="row between" key={x.id + x.variant}>
          {x.qty} × {x.name} {x.variant}
          <b>{usd(x.qty * x.price)}</b>
        </div>
      ))}
      <Amounts v={t.totals} />
      {buyer &&
        (t.yappy?.mode === "button" && !t.cancelled && !t.stage ? (
          <Link className="btn" to={paymentLink(t)}>
            {t.yappyStatus === "pending"
              ? "Consultar pago con Yappy"
              : "Pagar con Yappy"}
          </Link>
        ) : (
          <YappyPayment ticket={t} />
        ))}
      <button className="btn" onClick={() => pdf(t)}>
        Descargar resumen PDF
      </button>
    </section>
  );
}
export function Tracking() {
  const { id } = useParams(),
    s = useShop();
  const [status, setStatus] =
      useState<Pick<Ticket, "id" | "date" | "stage" | "cancelled">>(),
    [error, setError] = useState("");
  const item = id ? s.orders.find((t) => t.id === id) : undefined;
  // Los enlaces antiguos de pedidos sin pagar también reanudan el checkout.
  if (item?.yappy?.mode === "button" && !item.stage && !item.cancelled)
    return <Navigate replace to={paymentLink(item)} />;
  return (
    <Page title={id ? "Confirmación de pedido" : "Seguimiento de pedidos"}>
      <div className="narrow stack">
        {item ? (
          <>
            {!item.cancelled && !item.yappy && item.stage === 0 && (
              <div className="notice">
                Pedido registrado. El pago se coordina por separado.
              </div>
            )}
            <Receipt t={item} buyer />
          </>
        ) : (
          <>
            <form
              className="box stack"
              onSubmit={async (e) => {
                e.preventDefault();
                setStatus(undefined);
                setError("");
                try {
                  setStatus(
                    await api(
                      "track",
                      Object.fromEntries(new FormData(e.currentTarget)),
                    ),
                  );
                } catch (err) {
                  setError(issue(err));
                }
              }}
            >
              <h2>Consulta el estado de tu pedido</h2>
              <label>
                Número de pedido
                <input
                  required
                  name="id"
                  placeholder="PA-…"
                  defaultValue={id}
                />
              </label>
              <label>
                Correo de la compra
                <input
                  type="email"
                  required
                  name="email"
                  defaultValue={s.user?.Correo}
                />
              </label>
              <button className="btn">Consultar</button>
              {error && (
                <p role="alert" className="error">
                  {error}
                </p>
              )}
            </form>
            {status && (
              <div className="notice stack">
                <b>
                  {status.id} ·{" "}
                  {status.cancelled ? "Cancelado" : stages[status.stage]}
                </b>
                <p>{status.date}</p>
              </div>
            )}
          </>
        )}
        <Link className="link" to="/catalogo">
          Seguir comprando
        </Link>
      </div>
    </Page>
  );
}
export function Business() {
  const s = useShop(),
    [q, Q] = useState(""),
    [nonce, newNonce] = useState(() => requestId()),
    v = useTotals(true);
  return (
    <Page title="Ventas corporativas">
      <div className="corp mb-8">
        <div className="wrap">
          <h2>Equipamos tu empresa</h2>
          <p>
            Planifica compras por volumen, redes e infraestructura para tu
            negocio o institución en Panamá. Detalla tus requisitos para
            orientar la asesoría.
          </p>
        </div>
      </div>
      <div className="checkout">
        <div className="stack">
          <h2>Solicitud de cotización</h2>
          <input
            aria-label="Buscar para cotizar"
            placeholder="Buscar por modelo, marca o SKU"
            value={q}
            onChange={(e) => Q(e.target.value)}
          />
          {q && (
            <div className="stack">
              {s.products
                .filter((p) => p.id !== centProductId && search(p, q))
                .slice(0, 6)
                .map((p) => (
                  <button
                    className="row"
                    key={p.id}
                    onClick={() => {
                      s.add(p, 1, "", "quote");
                      Q("");
                    }}
                  >
                    <img alt="" width="55" src={p.images[0]} />
                    {p.name} +
                  </button>
                ))}
              {!s.products.some(
                (p) => p.id !== centProductId && search(p, q),
              ) && "Sin resultados"}
            </div>
          )}
          <Lines quote />
          {s.quote.length > 0 && <Amounts v={v} />}
        </div>
        <div className="box">
          <Form
            fields={[...contact, ...company, "Necesidades específicas"]}
            save={async (v2) => {
              if (!s.quote.length) {
                s.notify("Agrega productos antes de cotizar");
                return false;
              }
              await api("quote", {
                customer: v2,
                lines: s.quote,
                nonce,
                expectedTotal: v.total,
              });
              newNonce(requestId());
              s.patch({ quote: [] });
              await refresh();
              s.notify("Cotización guardada");
            }}
            button="Guardar cotización"
          />
        </div>
      </div>
      <h2 className="my-6">Historial de cotizaciones</h2>
      {s.quotes.map((t) => (
        <Receipt key={t.id} t={t} />
      ))}
    </Page>
  );
}
const optional = [
  "Código postal",
  "Correo de facturación",
  "Notas del pedido",
  "Edificio o residencia",
  "Apartamento",
  "Referencias",
  "Instrucciones de entrega",
];
const autocomplete: Fields = {
  Nombre: "given-name",
  Apellido: "family-name",
  Correo: "email",
  Teléfono: "tel",
  "Dirección de facturación": "billing street-address",
  "Código postal": "billing postal-code",
  "Razón social": "organization",
  Dirección: "shipping street-address",
};
function OrderLines() {
  const s = useShop();
  return s.cart.map((line) => {
    const p = s.products.find((p) => p.id === line.id);
    if (!p) return null;
    const remaining =
      p.stock -
      s.cart.reduce(
        (sum, x) =>
          sum + (x.id === p.id && x.variant !== line.variant ? x.qty : 0),
        0,
      );
    const update = (n: number) => {
      const cart = change(s.cart, p, line.variant, n);
      if (cart) s.patch({ cart });
      else s.notify("Cantidad no disponible en inventario");
    };
    return (
      <div key={line.id + line.variant} className="purchaseItem">
        <button
          type="button"
          aria-label={"Eliminar " + p.name}
          onClick={() => confirm("¿Eliminar este producto?") && update(0)}
        >
          <X />
        </button>
        <img width="54" height="54" src={p.images[0]} alt="" />
        <div>
          <Link to={"/producto/" + p.id}>{p.name}</Link>
          {line.variant && <small>{line.variant}</small>}
        </div>
        <Qty
          value={line.qty}
          max={Math.min(remaining, 999)}
          onChange={update}
        />
        <b>{usd(p.price * line.qty)}</b>
      </div>
    );
  });
}
export default function Checkout({ cent = false }: { cent?: boolean }) {
  const s = useShop(),
    nav = useNavigate();
  const [nonce] = useState(requestId);
  const terms = useRef<HTMLInputElement>(null);
  const sample = s.products.find((p) => p.id === centProductId);
  // Mantener el mismo componente de Yappy durante la reserva y al cambiar la URL.
  const [queryId] = useState(() =>
    new URLSearchParams(location.search).get("pedido"),
  );
  const [resume] = useState(() =>
    s.orders.find(
      (t) =>
        t.yappy?.mode === "button" &&
        (t.items[0]?.id === centProductId) === cent &&
        (queryId ? t.id === queryId : cent && t.yappyStatus === "pending"),
    ),
  );
  const [placed, setPlaced] = useState<Ticket | undefined>(resume);
  const lines =
    placed?.items ??
    (cent ? [{ id: centProductId, variant: "", qty: 1 }] : s.cart);
  const profile = resume?.customer ?? s.user;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [separate, setSeparate] = useState(
    Boolean(
      profile?.Dirección &&
      profile.Dirección !== profile["Dirección de facturación"],
    ),
  );
  const initialDelivery = cent
    ? centDelivery
    : new URLSearchParams(location.search).has("envio") &&
        s.delivery.includes(delivery[1])
      ? delivery[1]
      : s.delivery[0];
  const {
    register,
    watch,
    trigger,
    getValues,
    setValue,
    formState: { errors },
  } = useForm<Fields>({
    mode: "onTouched",
    defaultValues: {
      ...s.user,
      Tipo: "Persona natural",
      "Tipo de documento": "Cédula",
      Entrega: initialDelivery,
      Pago: cent
        ? "Yappy"
        : s.payments.find(
            (method) =>
              initialDelivery !== delivery[1] || method !== payments[3],
          ) || "",
      ...resume?.customer,
    },
  });
  const home = watch("Entrega") === delivery[1],
    region = watch("Provincia"),
    district = watch("Distrito"),
    business = watch("Tipo") === "Empresa",
    method = watch("Pago");
  const gateway =
    resume?.yappy?.mode === "button"
      ? resume.yappy.environment
      : cent
        ? "production"
        : method === "Yappy"
          ? s.yappyButton
          : null;
  const v =
    placed?.totals ??
    totals(
      lines,
      s.products,
      cent ? 0 : s.couponPercent,
      home ? +s.settings.Envío : 0,
      +s.settings.Impuesto,
    );
  const methods =
    cent || placed
      ? ["Yappy"]
      : s.payments.filter((k) => !home || k !== payments[3]);
  const opts: Record<string, string[]> = {
    "Tipo de documento": ["Cédula", "Pasaporte"],
    Tipo: ["Persona natural", "Empresa"],
    Provincia: Object.keys(cities),
    Distrito: Object.keys(cities[region] || {}),
    Corregimiento: cities[region]?.[district] || [],
  };
  const explanations: Fields = {
    Yappy: cent
      ? "Cobro real de B/.0.01 sin envío. Confirma el importe y Proyectos Alheir en tu app de Yappy."
      : s.yappyButton
        ? "Usa el celular registrado en Yappy. Confirma el importe y Proyectos Alheir en tu app."
        : s.yappyEnabled
          ? "Al confirmar verás el alias de Yappy Comercial y la referencia para pagar desde tu app."
          : "Coordinaremos contigo el pago por Yappy después de confirmar el pedido.",
    [payments[1]]:
      "Coordinaremos el pago con tarjeta al recibir tu pedido. No ingreses los datos de tu tarjeta aquí.",
    [payments[2]]: "Te compartiremos los datos bancarios al recibir tu pedido.",
    [payments[3]]: "Paga en tienda al retirar tus productos.",
  };
  const shipping = [
    "Provincia",
    "Distrito",
    "Corregimiento",
    "Calle",
    ...(separate ? ["Dirección"] : []),
    "Edificio o residencia",
    "Apartamento",
    "Referencias",
    "Instrucciones de entrega",
  ];
  if (cent && s.isAdmin)
    return (
      <Empty text="Abre este enlace como comprador en una ventana privada o cierra la sesión de administración." />
    );
  if (queryId && !resume)
    return (
      <Empty text="No encontramos este pedido en tu sesión. Revisa su estado antes de volver a pagar." />
    );
  if (resume && resume.stage > 0)
    return <Navigate replace to={"/confirmacion/" + resume.id} />;
  if (resume?.cancelled) return <Empty text="El pedido fue cancelado." />;
  if (
    cent &&
    !placed &&
    (!s.centCheckout || !sample || sample.stock < 1 || v.total !== 0.01)
  )
    return (
      <Empty text="El producto de prueba no está disponible en este momento." />
    );
  if (!lines.length && !placed) return <Empty text="Tu carrito está vacío" />;
  async function submit(payerPhone?: string) {
    if (busy || !s.online) return;
    if (placed) return placed.id;
    setError("");
    const keys = [
      ...contact,
      "Tipo de documento",
      "Documento",
      "Tipo",
      ...(business ? company : []),
      "Dirección de facturación",
      "Código postal",
      "Correo de facturación",
      "Notas del pedido",
      "Entrega",
      ...(home ? shipping : []),
      "Pago",
    ];
    if (!(await trigger(keys, { shouldFocus: true }))) return;
    if (!terms.current?.reportValidity()) return;
    const customer = Object.fromEntries(
      keys.map((k) => [k, getValues(k)?.trim()]),
    );
    customer["Correo de facturación"] ||= customer.Correo;
    if (home && !separate)
      customer.Dirección = customer["Dirección de facturación"];
    if (
      (!cent && !s.delivery.includes(customer.Entrega)) ||
      !methods.includes(customer.Pago)
    ) {
      setError("Revisa las opciones de envío y pago disponibles.");
      return;
    }
    setBusy(true);
    try {
      const { id } = await api<{ id: string }>("order", {
        customer,
        lines,
        coupon: cent ? "" : s.coupon,
        acceptedTerms: terms.current.checked,
        payerPhone,
        nonce,
        expectedTotal: v.total,
      });
      if (gateway) {
        setPlaced({ ...ticket("PA", customer, lines, s.products, v), id });
        if (!cent) s.patch({ cart: [], coupon: "", couponPercent: 0 });
        nav("?pedido=" + id, { replace: true });
        return id;
      }
      s.patch({ cart: [], coupon: "", couponPercent: 0 });
      await refresh().catch(() =>
        s.notify("Pedido registrado. Anota el número de confirmación."),
      );
      nav("/confirmacion/" + id, { replace: true });
    } catch (err) {
      if (err instanceof ApiError && err.status === 409)
        await refresh().catch(() => {});
      // El botón muestra el error real. Solo la validación del formulario devuelve undefined.
      if (gateway) throw err;
      setError(issue(err));
    } finally {
      setBusy(false);
    }
  }
  function field(k: string, wide = false, placeholder = "") {
    const opt = optional.includes(k);
    const props = {
      ...register(k, {
        validate: (value) =>
          (opt && !value?.trim()) ||
          (opts[k]
            ? opts[k].includes(value) || "Selecciona una opción"
            : schema(k).safeParse(value || "").error?.issues[0].message ||
              true),
        onChange: () => {
          if (k === "Provincia") setValue("Distrito", "");
          if (k === "Provincia" || k === "Distrito")
            setValue("Corregimiento", "");
        },
      }),
      "aria-label": k === "Tipo" ? "Facturar a" : k,
      "aria-invalid": !!errors[k],
      "aria-required": !opt,
      autoComplete: autocomplete[k],
    };
    return (
      <label key={k} className={wide ? "wide" : ""}>
        {k === "Tipo" ? "Facturar a" : k}{" "}
        {opt ? <span>(opcional)</span> : <em aria-hidden="true">*</em>}
        {opts[k] ? (
          <select {...props}>
            <option value="">Seleccionar</option>
            {opts[k].map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        ) : k === "Notas del pedido" ? (
          <textarea
            {...props}
            placeholder={placeholder}
            rows={3}
            maxLength={220}
          />
        ) : (
          <input
            {...props}
            placeholder={placeholder}
            inputMode={
              k === "Teléfono" ? "tel" : k.includes("Correo") ? "email" : "text"
            }
          />
        )}
        {errors[k] && <small role="alert">{errors[k].message}</small>}
      </label>
    );
  }
  return (
    <form
      className="purchase"
      onSubmit={(e) => {
        e.preventDefault();
        if (!gateway && !placed) void submit();
      }}
    >
      <h1 className="sr-only">Finalizar compra</h1>
      <fieldset disabled={busy} className="purchaseGrid">
        <fieldset className="billing" disabled={!!placed}>
          <div className="row between flex-wrap">
            <h2>Detalles de facturación</h2>
            {!s.user && !placed && (
              <Link className="link" to="/cuenta">
                Iniciar sesión
              </Link>
            )}
          </div>
          <div className="purchaseFields">
            {field("Nombre")}
            {field("Apellido")}
            {field("Tipo de documento")}
            {field("Documento")}
            {field("Tipo", true)}
            {business && (
              <>
                {field("Razón social", true)}
                {field("RUC")}
                {field("DV")}
              </>
            )}
            <label>
              País / Región
              <input readOnly value="Panamá" />
            </label>
            {field("Código postal")}
            {field(
              "Dirección de facturación",
              true,
              "Ciudad, calle, casa o edificio",
            )}
            {field("Teléfono", false, "6XXX-XXXX")}
            {field("Correo")}
            {field(
              "Correo de facturación",
              true,
              "Dejar en blanco para usar el mismo correo",
            )}
            {field(
              "Notas del pedido",
              true,
              "Escribe aquí cualquier indicación para tu pedido.",
            )}
          </div>
        </fieldset>
        <section className="purchaseSummary">
          <h2>Tu pedido</h2>
          <fieldset disabled={!!placed} className="purchaseCard">
            <div className="row between purchaseHeading">
              <span>Producto</span>
              <span>Subtotal</span>
            </div>
            {placed ? (
              placed.items.map((item) => (
                <div key={item.id + item.variant} className="centLine row">
                  <div className="grow">
                    <strong>
                      {item.name} {item.variant}
                    </strong>
                    <small>Cantidad · {item.qty}</small>
                  </div>
                  <b>{usd(item.price * item.qty)}</b>
                </div>
              ))
            ) : cent && sample ? (
              <div className="centLine row">
                <img width={64} height={64} alt="" src={sample.images[0]} />
                <div className="grow">
                  <strong>{sample.name}</strong>
                  <small>1 unidad · Sin envío</small>
                </div>
                <b>{usd(sample.price)}</b>
              </div>
            ) : (
              <OrderLines />
            )}
            <div className="row between">
              Subtotal <b>{usd(v.subtotal)}</b>
            </div>
            {!!v.discount && (
              <div className="row between purchaseDiscount">
                {placed ? "Descuento" : "Cupón " + s.coupon}{" "}
                <b>−{usd(v.discount)}</b>
              </div>
            )}
            {placed || cent ? (
              <div className="row between">
                {cent ? "Envío" : placed?.customer.Entrega}{" "}
                <b>
                  {cent ? "No aplica" : v.shipping ? usd(v.shipping) : "Gratis"}
                </b>
              </div>
            ) : (
              <fieldset className="purchaseShipping">
                <legend>Envío</legend>
                {s.delivery.map((k) => (
                  <label key={k}>
                    <input
                      type="radio"
                      value={k}
                      {...register("Entrega", {
                        onChange: (e) => {
                          if (
                            e.target.value === delivery[1] &&
                            method === payments[3]
                          )
                            setValue(
                              "Pago",
                              s.payments.find((m) => m !== payments[3]) || "",
                            );
                        },
                      })}
                    />
                    {k === delivery[1] ? <Truck /> : <Store />}
                    {k}
                    <b>
                      {k === delivery[1] && Number(s.settings.Envío)
                        ? usd(+s.settings.Envío)
                        : "Gratis"}
                    </b>
                  </label>
                ))}
                {!s.delivery.length && (
                  <p role="alert">Sin opciones de entrega disponibles.</p>
                )}
              </fieldset>
            )}
            {home && (
              <div className="purchaseFields">
                <label className="purchaseCheck wide">
                  <input
                    type="checkbox"
                    checked={separate}
                    onChange={(e) => setSeparate(e.target.checked)}
                  />
                  Enviar a una dirección diferente
                </label>
                {shipping.map((k) =>
                  field(
                    k,
                    [
                      "Dirección",
                      "Referencias",
                      "Instrucciones de entrega",
                    ].includes(k),
                  ),
                )}
              </div>
            )}
            <div className="row between">
              {taxLabel(v.taxRate)} <b>{usd(v.tax)}</b>
            </div>
            <div className="row between purchaseTotal" aria-live="polite">
              Total <strong>{usd(v.total)}</strong>
            </div>
          </fieldset>
          <fieldset disabled={!!placed} className="purchaseMethods">
            <legend>Forma de pago</legend>
            {methods.map((k) => {
              const Icon =
                [Smartphone, CreditCard, Landmark, ShoppingBag][
                  payments.indexOf(k)
                ] || CreditCard;
              return (
                <div key={k}>
                  <label>
                    <input type="radio" value={k} {...register("Pago")} />
                    <Icon />
                    {k}
                  </label>
                  {method === k && <p>{explanations[k]}</p>}
                </div>
              );
            })}
            {!methods.length && (
              <p role="alert">No hay métodos de pago para esta entrega.</p>
            )}
          </fieldset>
          <p className="purchasePrivacy">
            Usaremos tus datos para procesar el pedido según nuestra{" "}
            <Link to="/privacidad" target="_blank" rel="noopener">
              política de privacidad
            </Link>
            .
          </p>
          <label className="purchaseCheck">
            <input
              ref={terms}
              type="checkbox"
              required
              defaultChecked={!!resume}
              disabled={!!placed}
            />
            <span>
              He leído y acepto los{" "}
              <Link to="/terminos" target="_blank" rel="noopener">
                términos y condiciones
              </Link>{" "}
              <em aria-hidden="true">*</em>
            </span>
          </label>
          {error && (
            <div className="error" role="alert">
              {error}
            </div>
          )}
          {gateway ? (
            <div className="mt-4 stack">
              {placed && (
                <small>
                  Pedido {placed.id} · {usd(v.total)}
                </small>
              )}
              <PaymentWidget
                enabled={
                  s.online &&
                  (resume?.yappyStatus === "pending" ||
                    (cent ? s.centCheckout : s.yappyButton === gateway))
                }
                environment={gateway}
                id={resume?.id}
                initialStatus={resume?.yappyStatus}
                billingPhone={watch("Teléfono")}
                amount={v.total}
                checkout={submit}
              />
            </div>
          ) : (
            <button
              type="submit"
              className="btn"
              disabled={
                busy || !s.online || !methods.length || !s.delivery.length
              }
            >
              <LockKeyhole />
              {busy ? "Guardando…" : "Confirmar pedido"}
            </button>
          )}
        </section>
      </fieldset>
    </form>
  );
}
