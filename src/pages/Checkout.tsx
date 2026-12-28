import { useForm } from "react-hook-form";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useState } from "react";
import { useShop } from "../state/store";
import { ticket } from "../services/orders";
import { simulate } from "../services/payments";
import { stockOf } from "../services/inventory";
import { useTotals } from "../hooks/useTotals";
import { contact, company, schema, Form } from "../components/Forms";
import { Page, Empty } from "../components/common";
import { Lines, Amounts } from "../components/Cart";
import { pdf } from "../services/pdf";
import { stages, payments } from "../config/shop";
import { usd, stamp } from "../utils";
import type { Fields, Ticket } from "../types";
import geo from "../data/panama.json";
import { search } from "../services/catalog";
const cities: Record<string, Record<string, string[]>> = geo;
export function Receipt({ t }: { t: Ticket }) {
  const order = !t.id.startsWith("COT");
  return (
    <section className="box stack">
      <h2>{t.id}</h2>
      <p>
        {t.date} · {t.customer["Razón social"] || t.customer.Nombre}
      </p>
      {order && (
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
            {t.customer.Entrega} · Estimación de prueba de 2 a 4 días hábiles
          </p>
        </>
      )}
      {t.items.map((x) => (
        <div className="row between" key={x.id + x.variant}>
          {x.qty} × {x.name} {x.variant}
          <b>{usd(x.qty * x.price)}</b>
        </div>
      ))}
      <Amounts v={t.totals} />
      <button className="btn" onClick={() => pdf(t)}>
        Descargar PDF de demostración
      </button>
    </section>
  );
}
export function Tracking() {
  const { id } = useParams(),
    s = useShop(),
    [code, C] = useState(id || ""),
    [ref, R] = useState(id);
  const item = s.orders.find((t) => t.id === ref);
  return (
    <Page title={id ? "Confirmación de pedido" : "Seguimiento de pedidos"}>
      <div className="narrow stack">
        {!id && (
          <form
            className="row"
            onSubmit={(e) => {
              e.preventDefault();
              R(code.trim().toUpperCase());
            }}
          >
            <input
              required
              aria-label="Número de pedido"
              placeholder="Ejemplo PA-1000"
              value={code}
              onChange={(e) => C(e.target.value)}
            />
            <button className="btn">Consultar</button>
          </form>
        )}
        <p>Simulación local · No se realizó ningún cobro.</p>
        {item ? (
          <Receipt t={item} />
        ) : (
          ref && <p>Pedido no encontrado en este navegador.</p>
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
            save={(v2) => {
              if (!s.quote.length) {
                s.notify("Agrega productos antes de cotizar");
                return false;
              }
              s.patch({
                quotes: [
                  ticket("COT", v2, s.quote, s.products, v),
                  ...s.quotes,
                ],
                quote: [],
              });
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
    [step, S] = useState(0);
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
    "Pago simulado",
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
    if (!(await trigger(fields[step], { shouldFocus: true }))) return;
    if (step < 3) {
      S(step + 1);
      window.scrollTo(0, 0);
      return;
    }
    const customer = Object.fromEntries(
      fields.flat().map((k) => [k, getValues(k)]),
    );
    if (!opts.Pago.includes(customer.Pago) || !simulate(customer.Pago, v.total))
      return s.notify("Selecciona un pago válido");
    const order = ticket("PA", customer, s.cart, s.products, v);
    const products = s.products.map((p) => {
      const n = s.cart
        .filter((x) => x.id === p.id)
        .reduce((a, x) => a + x.qty, 0);
      return n ? stockOf(p, p.stock - n) : p;
    });
    if (products.some((p) => p.stock < 0))
      return s.notify("Revisa la disponibilidad en tu carrito");
    s.patch({
      orders: [order, ...s.orders],
      products,
      cart: [],
      coupon: "",
      moves: [stamp() + " · Salida " + order.id, ...s.moves],
    });
    nav("/confirmacion/" + order.id, { replace: true });
  }
  return (
    <Page title="Finalizar compra">
      <div className="notice">
        Compra de demostración · Usa datos ficticios. No se procesan pagos ni
        envíos.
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
              Compra como invitado o{" "}
              <button
                className="link"
                onClick={() => {
                  s.patch({ user: s.users[0] });
                  Object.entries(s.users[0]).forEach(([k, v]) =>
                    setValue(k, v),
                  );
                }}
              >
                usar cuenta demo
              </button>
            </p>
          )}
          {step === 3 && (
            <p>Selecciona un método ficticio. No ingreses datos bancarios.</p>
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
              <button className="btn" type="submit">
                {step === 3 ? "Confirmar pedido simulado" : "Continuar"}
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
