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

export function CentavoSettings() {
  const [result, set] = useState<Result>();
  const [error, fail] = useState("");
  const [busy, lock] = useState(false);
  const [validated, setValidated] = useState("");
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
      <h3>Yappy Comercial · Cobro privado</h3>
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
      {error && <p role="alert">{error}</p>}
      {result && !closed && (
        <>
          <button
            className="link"
            type="button"
            disabled={busy}
            onClick={async () => {
              lock(true);
              fail("");
              setValidated("");
              try {
                const { domain } = await api<{ domain: string }>(
                  "centValidate",
                );
                setValidated(domain);
              } catch (err) {
                fail(issue(err));
              } finally {
                lock(false);
              }
            }}
          >
            Validar comercio
          </button>
          <small role="status">
            {validated
              ? "Yappy autorizó el comercio para " +
                validated +
                ". No se generó ningún cobro."
              : "Comprueba el ID y dominio con Yappy sin crear una orden ni cerrar tu sesión."}
          </small>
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
