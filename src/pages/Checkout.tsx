import { YappyPayment } from "../components/Yappy";
import { useForm } from "react-hook-form";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useState } from "react";
import { useShop, refresh } from "../state/store";
import { api, ApiError, issue } from "../services/api";

import { useTotals } from "../hooks/useTotals";
import { contact, company, schema, Form } from "../components/Forms";
import { Page, Empty } from "../components/common";
import { Lines, Amounts } from "../components/Cart";
import { pdf } from "../services/pdf";
import { stages, payments } from "../config/shop";
import { usd } from "../utils";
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
export function Receipt({
  t,
  buyer = false,
  detail = false,
}: {
  t: Ticket;
  buyer?: boolean;
  detail?: boolean;
}) {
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
            <p>{t.customer.Entrega} · Fecha por confirmar</p>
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
        (t.yappy?.mode === "button" && !detail && !t.cancelled && !t.stage ? (
          <Link className="btn" to={"/confirmacion/" + t.id}>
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
            <Receipt t={item} buyer detail />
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
                .filter((p) => search(p, q))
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
              {!s.products.some((p) => search(p, q)) && "Sin resultados"}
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
export default function Checkout() {
  const s = useShop(),
    nav = useNavigate(),
    [step, S] = useState(0),
    [nonce] = useState(() => requestId()),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const {
    register,
    watch,
    trigger,
    getValues,
    setValue,
    formState: { errors },
  } = useForm<Fields>({
    defaultValues: {
      ...s.user,
      Tipo: "Persona natural",
      "Tipo de documento": "Cédula",
      Entrega:
        location.search.includes("envio") &&
        s.delivery.includes("Entrega a domicilio")
          ? "Entrega a domicilio"
          : s.delivery[0],
    },
  });
  const home = watch("Entrega") === "Entrega a domicilio",
    region = watch("Provincia"),
    district = watch("Distrito"),
    v = useTotals(false, home);
  const opts: Record<string, string[]> = {
    "Tipo de documento": ["Cédula", "Pasaporte"],
    Tipo: ["Persona natural", "Empresa"],
    Entrega: s.delivery,
    Provincia: Object.keys(cities),
    Distrito: Object.keys(cities[region] || {}),
    Corregimiento: cities[region]?.[district] || [],
    Pago: s.payments.filter((k) => !home || k !== payments[3]),
  };
  const steps = [
    "Información personal",
    "Facturación",
    "Entrega",
    "Forma de pago",
    "Confirmación",
  ];
  const fields = [
    [...contact, "Tipo de documento", "Documento"],
    [
      "Tipo",
      ...(watch("Tipo") === "Empresa" ? company : []),
      "Dirección de facturación",
      "Correo de facturación",
    ],
    [
      "Entrega",
      ...(home
        ? [
            "Provincia",
            "Distrito",
            "Corregimiento",
            "Dirección",
            "Calle",
            "Edificio o residencia",
            "Apartamento",
            "Referencias",
            "Instrucciones de entrega",
          ]
        : []),
    ],
    ["Pago"],
  ];
  const optional = [
    "Edificio o residencia",
    "Apartamento",
    "Referencias",
    "Instrucciones de entrega",
  ];
  if (!s.cart.length) return <Empty text="Tu carrito está vacío" />;
  async function submit() {
    if (busy) return;
    setError("");
    if (!(await trigger(fields[step], { shouldFocus: true }))) return;
    if (step < 3) {
      S(step + 1);
      window.scrollTo(0, 0);
      return;
    }
    const customer = Object.fromEntries(
      fields.flat().map((k) => [k, getValues(k)]),
    );
    setBusy(true);
    try {
      const { id } = await api<{ id: string }>("order", {
        customer,
        lines: s.cart,
        coupon: s.coupon,
        nonce,
        expectedTotal: v.total,
      });
      s.patch({ cart: [], coupon: "", couponPercent: 0 });
      await refresh().catch(() =>
        s.notify("Pedido registrado. Anota el número de confirmación."),
      );
      nav("/confirmacion/" + id, { replace: true });
    } catch (err) {
      setError(issue(err));
      if (err instanceof ApiError && err.status === 409)
        await refresh().catch(() => {});
    } finally {
      setBusy(false);
    }
  }
  return (
    <Page title="Finalizar compra">
      <div className="notice">
        Al confirmar, guardaremos el pedido y reservaremos las unidades.{" "}
        {s.yappyButton && watch("Pago") === "Yappy"
          ? "Podrás pagar con el botón de Yappy en la confirmación del pedido."
          : s.yappyEnabled && watch("Pago") === "Yappy"
            ? "Verás el alias de Yappy Comercial y la referencia para pagar al finalizar."
            : "El pago se coordina por separado."}
      </div>
      <div className="stages">
        {steps.map((k, i) => (
          <span key={k} className={step >= i ? "done" : ""}>
            {i + 1}. {k}
          </span>
        ))}
      </div>
      <div className="checkout">
        <div className="box stack">
          <h2>{steps[step]}</h2>
          {!step && !s.user && (
            <p>
              Continúa como invitado o{" "}
              <Link className="link" to="/cuenta">
                inicia sesión
              </Link>
            </p>
          )}
          {step === 3 && (
            <p>
              {s.yappyButton && watch("Pago") === "Yappy"
                ? "Confirma el pago en tu app. El pedido se actualizará automáticamente."
                : s.yappyEnabled && watch("Pago") === "Yappy"
                  ? "Pagarás en la app de Yappy. Aquí podrás verificar el abono sin compartir tu PIN."
                  : "Selecciona cómo prefieres pagar. No ingreses datos bancarios."}
            </p>
          )}
          {error && (
            <div className="error" role="alert">
              {error}
            </div>
          )}
          <form
            className="form"
            autoComplete="off"
            onSubmit={(e) => {
              e.preventDefault();
              submit();
            }}
          >
            {fields[step].map((k) => {
              const field = register(k, {
                validate: (v) =>
                  optional.includes(k) ||
                  (opts[k]
                    ? opts[k].includes(v) || "Selecciona una opción"
                    : schema(k).safeParse(v).error?.issues[0].message || true),
                onChange: () => {
                  if (k === "Provincia") setValue("Distrito", "");
                  if (["Provincia", "Distrito"].includes(k))
                    setValue("Corregimiento", "");
                  if (k === "Entrega") setValue("Pago", "");
                },
              });
              return (
                <label key={k}>
                  {k}
                  {optional.includes(k) && " (opcional)"}
                  {opts[k] ? (
                    <select {...field}>
                      <option value="">Seleccionar</option>
                      {opts[k].map((x) => (
                        <option key={x}>{x}</option>
                      ))}
                    </select>
                  ) : (
                    <input
                      {...field}
                      inputMode={
                        k === "Teléfono"
                          ? "tel"
                          : k.includes("Correo")
                            ? "email"
                            : "text"
                      }
                    />
                  )}
                  <small role="alert">{errors[k]?.message}</small>
                </label>
              );
            })}
            <div className="row wide flex-wrap">
              {step > 0 && (
                <button type="button" onClick={() => S(step - 1)}>
                  Anterior
                </button>
              )}
              <button
                className="btn"
                type="submit"
                disabled={busy || !s.online}
              >
                {busy
                  ? "Guardando…"
                  : step === 3
                    ? "Confirmar pedido"
                    : "Continuar"}
              </button>
            </div>
          </form>
        </div>
        <div className="box stack">
          <h2>Tu pedido</h2>
          <Lines read />
          <Amounts v={v} />
        </div>
      </div>
    </Page>
  );
}
