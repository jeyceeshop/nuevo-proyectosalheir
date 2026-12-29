import { useEffect, useState } from "react";
import { ShieldCheck } from "lucide-react";
import { api, issue } from "../services/api";
import { outcomes, PaymentWidget } from "./YappyButton";
import type { YappyStatus } from "../types";

type Result = {
  orderId: string | null;
  status: YappyStatus | "ready" | "none" | "creating" | "aborted";
};
function detail(data: Result) {
  if (data.status === "none") return "Todavía no se ha iniciado el cobro.";
  if (data.status === "creating") return "Preparando el cobro…";
  if (data.status === "ready") return "El pago aún no se ha iniciado.";
  if (data.status === "aborted") return "El intento anterior no se completó.";
  return outcomes[data.status];
}

type Diagnostics = {
  domain: string;
  updates: boolean;
  product: boolean;
  method: boolean;
  button: boolean;
};

type Validation = {
  domain: string;
  serverTime: number;
  unit: "segundos" | "milisegundos" | null;
  offset: number | null;
};

export function CentavoSettings() {
  const [report, setReport] = useState<Diagnostics>();
  const [result, set] = useState<Result>();
  const [error, fail] = useState("");
  const [busy, lock] = useState(false);
  const [validated, setValidated] = useState<
    Validation & { browserOffset: number }
  >();
  async function check() {
    lock(true);
    fail("");
    try {
      set(await api<Result>("centOwner"));
    } catch (err) {
      fail(issue(err));
    } finally {
      lock(false);
    }
  }
  useEffect(() => {
    void check();
  }, []);
  const closed = result && ["pending", "creating", "E"].includes(result.status);
  return (
    <section className="deskBox stack">
      <h3>Yappy Comercial · Checkout de B/.0.01</h3>
      <p>
        Revisa la configuración de la tienda sin crear pedidos ni enviar
        solicitudes de pago.
      </p>
      <button
        type="button"
        className="link"
        disabled={busy}
        onClick={async () => {
          lock(true);
          fail("");
          setReport(undefined);
          try {
            setReport(await api<Diagnostics>("centDiagnostics"));
          } catch (err) {
            fail(issue(err));
          } finally {
            lock(false);
          }
        }}
      >
        Revisar configuración del checkout
      </button>
      {report && (
        <div className="stack" role="status">
          <strong>{report.domain}</strong>
          <span>
            {report.updates
              ? "Inventario · Actualizaciones protegidas"
              : "Inventario · Aplica 007_actualizaciones_tienda.sql en Supabase"}
          </span>
          <span>
            {report.product
              ? "Producto de prueba · Disponible"
              : "Producto de prueba · Revisa el SKU, el precio y las existencias"}
          </span>
          <span>
            {report.method
              ? "Método de pago · Yappy habilitado"
              : "Método de pago · Activa Yappy"}
          </span>
          <span>
            {report.button
              ? "Supabase · Función del botón disponible"
              : "Supabase · Revisa la función del botón"}
          </span>
          <small>
            Esta revisión no verifica cobros ni la recepción de notificaciones
            de Yappy.
          </small>
        </div>
      )}
      <button
        className="link"
        type="button"
        disabled={busy}
        onClick={async () => {
          lock(true);
          fail("");
          setValidated(undefined);
          try {
            const data = await api<Validation>("centValidate");
            setValidated({
              ...data,
              browserOffset: Math.round((Date.now() - data.serverTime) / 1000),
            });
          } catch (err) {
            fail(issue(err));
          } finally {
            lock(false);
          }
        }}
      >
        Validar comercio y hora
      </button>
      {validated ? (
        <div className="stack" role="status">
          <strong>Yappy autorizó el comercio para {validated.domain}.</strong>
          <span>
            {validated.offset === null
              ? "Yappy no devolvió una hora reconocible."
              : `Hora de Yappy en ${validated.unit} · Diferencia aproximada con el servidor de la tienda de ${validated.offset} s.`}
          </span>
          <span>
            Diferencia aproximada entre este dispositivo y el servidor de la
            tienda de {validated.browserOffset} s.
          </span>
          <small>
            La latencia puede afectar estas cifras. Esta consulta no generó
            ningún cobro.
          </small>
        </div>
      ) : (
        <small>
          Compara la hora de Yappy, la tienda y este dispositivo sin abrir una
          orden.
        </small>
      )}
      {error && <p role="alert">{error}</p>}
      <h3>Cobro privado del propietario</h3>
      <p>
        El importe es de <strong>B/.0.01</strong>. Es un pago real y solo se
        puede completar una vez. No modifica los productos ni el inventario.
      </p>
      {result && (
        <p role="status">
          {detail(result)} {result.orderId && " · " + result.orderId}
        </p>
      )}
      {result?.status === "pending" && (
        <small>
          Aún no hemos recibido el estado final de Yappy. Si la solicitud figura
          como expirada, no la apruebes ni inicies otro pago. Actualizar estado
          solo consulta la referencia anterior.
        </small>
      )}
      {result && !closed && (
        <>
          <small>
            Al continuar se cerrará tu sesión de administración. Tendrás 15
            minutos para iniciar el pago. Una vez iniciado, sigue el plazo que
            indique Yappy.
          </small>
          <button
            className="btn"
            type="button"
            disabled={busy}
            onClick={async () => {
              if (
                !confirm(
                  "¿Cerrar la sesión del panel y continuar al pago real de B/.0.01 con Yappy?",
                )
              )
                return;
              lock(true);
              fail("");
              try {
                await api("centOpen");
                window.location.replace("/admin/yappy");
              } catch (err) {
                fail(issue(err));
                lock(false);
              }
            }}
          >
            Continuar al pago de B/.0.01
          </button>
        </>
      )}
      {result?.status !== "E" && (
        <button type="button" className="link" disabled={busy} onClick={check}>
          Actualizar estado
        </button>
      )}
    </section>
  );
}

export function CentavoPage() {
  const [result, set] = useState<Result>();
  const [error, fail] = useState("");
  useEffect(() => {
    api<Result>("centStatus")
      .then(set)
      .catch(() =>
        fail(
          "La sesión de pago no está disponible. Consulta el estado en el panel del propietario.",
        ),
      );
  }, []);
  return (
    <main
      className="narrow stack"
      style={{ padding: "48px 16px", margin: "auto" }}
    >
      <div className="box stack">
        <h1>Alheir · Pago privado</h1>
        {error ? (
          <p role="alert">{error}</p>
        ) : !result ? (
          <p>Consultando el estado…</p>
        ) : (
          <>
            <p>Referencia · {result.orderId}</p>
            {result.status === "ready" ||
            result.status === "creating" ||
            result.status === "pending" ? (
              <>
                <p>
                  Comercio e importe esperados ·{" "}
                  <strong>Proyectos Alheir</strong> · <strong>B/.0.01</strong>
                </p>
                <PaymentWidget
                  environment="production"
                  enabled
                  amount={0.01}
                  initialStatus={
                    result.status === "ready" ? undefined : "pending"
                  }
                />
              </>
            ) : (
              <strong className="row" role="status">
                {result.status === "E" && <ShieldCheck />}
                {detail(result)} · B/.0.01
              </strong>
            )}
          </>
        )}
        <a href="/admin" className="link">
          Volver a administración
        </a>
      </div>
    </main>
  );
}
