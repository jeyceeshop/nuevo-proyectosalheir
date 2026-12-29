import { useEffect, useRef, useState } from "react";
import { Smartphone } from "lucide-react";
import { api, issue } from "../services/api";
import { refresh, useShop } from "../state/store";
import type { Ticket, YappyEnvironment, YappyStatus } from "../types";
import { usd } from "../utils";

const cdn = {
  sandbox:
    "https://bt-cdn-uat.yappycloud.com/v1/cdn/web-component-btn-yappy.js",
  production: "https://bt-cdn.yappy.cloud/v1/cdn/web-component-btn-yappy.js",
};
type Payment = { transactionId: string; documentName: string; token: string };
type Widget = HTMLElement & {
  isButtonLoading: boolean;
  eventPayment: (data: Payment) => void;
};
export const outcomes = {
  R: "Yappy rechazó la solicitud.",
  X: "La solicitud de pago expiró.",
  C: "El pago se canceló en la aplicación.",
  E: "Pago verificado por Yappy.",
  pending: "Esperando confirmación de Yappy.",
};
async function loadWidget(environment: YappyEnvironment) {
  const script =
    document.querySelector<HTMLScriptElement>("script[data-yappy]");
  if (script && script.src !== cdn[environment])
    throw new Error("Recarga la página para actualizar Yappy.");
  if (!script) {
    const module = document.createElement("script");
    module.type = "module";
    module.src = cdn[environment];
    module.dataset.yappy = environment;
    module.addEventListener("error", () => module.remove(), { once: true });
    document.head.append(module);
  }
  return customElements.whenDefined("btn-yappy");
}
export function YappyButton({
  ticket,
  environment,
}: {
  ticket: Ticket;
  environment: YappyEnvironment;
}) {
  const id = ticket.id;
  const enabled = useShop((s) => s.yappyButton === environment);
  const container = useRef<HTMLDivElement>(null);
  const [message, setMessage] = useState("");
  const [waiting, setWaiting] = useState(ticket.yappyStatus === "pending");
  const [checking, setChecking] = useState(false);
  const [cycle, restart] = useState(0);
  const [pollCycle, pollAgain] = useState(0);
  const [retry, setRetry] = useState(false);
  const [offline, setOffline] = useState(false);
  const [slow, setSlow] = useState(false);

  useEffect(() => {
    const host = container.current;
    if (!host || !enabled || ticket.yappyStatus === "pending") return;
    let active = true,
      locked = false;
    const button = document.createElement("btn-yappy") as Widget;
    button.setAttribute("theme", "blue");
    button.setAttribute("rounded", "true");
    const timeout = setTimeout(() => {
      if (!customElements.get("btn-yappy")) {
        setRetry(true);
        setMessage("No se pudo cargar el botón de Yappy.");
      }
    }, 10000);
    const online = (event: Event) =>
      setOffline((event as CustomEvent).detail === false);
    const finish = () => {
      if (!locked) return;
      button.isButtonLoading = false;
      setMessage("Consultando el resultado del pago…");
      setWaiting(true);
    };
    const start = async () => {
      if (locked) return;
      locked = true;
      button.isButtonLoading = true;
      setMessage("Preparando el pago…");
      try {
        const data = await api<Payment>("yappyStart", { id });
        if (!active) return;
        setMessage("");
        setWaiting(true);
        button.eventPayment(data);
      } catch (err) {
        if (!active) return;
        button.isButtonLoading = false;
        setMessage(issue(err));
        setWaiting(true);
      }
    };
    button.addEventListener("eventClick", start);
    button.addEventListener("isYappyOnline", online);
    button.addEventListener("eventError", finish);
    button.addEventListener("eventSuccess", finish);
    host.replaceChildren(button);
    void loadWidget(environment)
      .then(() => {
        if (!active) return;
        clearTimeout(timeout);
        setRetry(false);
      })
      .catch((err) => {
        if (active) {
          clearTimeout(timeout);
          setMessage(issue(err));
        }
      });
    return () => {
      active = false;
      clearTimeout(timeout);
      button.removeEventListener("eventClick", start);
      button.removeEventListener("isYappyOnline", online);
      button.removeEventListener("eventError", finish);
      button.removeEventListener("eventSuccess", finish);
      button.remove();
    };
  }, [enabled, environment, id, cycle, ticket.yappyStatus]);

  useEffect(() => {
    if (!waiting || !enabled) return;
    let active = true,
      timer: number;
    const start = Date.now();
    async function poll() {
      setChecking(true);
      try {
        const { status } = await api<{
          status: YappyStatus | "ready" | "cancelled";
        }>("yappyStatus", { id });
        if (!active) return;
        if (status !== "pending") {
          await refresh();
          if (!active) return;
          if (status !== "E" && status !== "cancelled") {
            if (status !== "ready") setMessage(outcomes[status]);
            setWaiting(false);
            setSlow(false);
            restart((n) => n + 1);
          }
          return;
        }
        if (Date.now() - start < 6 * 60 * 1000)
          timer = window.setTimeout(poll, 5000);
        else setSlow(true);
      } catch (err) {
        if (active) {
          setMessage(issue(err));
          setSlow(true);
        }
      } finally {
        if (active) setChecking(false);
      }
    }
    void poll();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [id, waiting, enabled, pollCycle]);

  return (
    <section className="yappyPayment stack" aria-label="Pago con Yappy">
      <div className="row between flex-wrap">
        <h3 className="row">
          <Smartphone />
          Yappy Comercial
        </h3>
        <strong>{usd(ticket.totals.total)}</strong>
      </div>
      {environment === "sandbox" && (
        <strong>Modo de pruebas · Sin cobros reales</strong>
      )}
      {!enabled ? (
        <p>
          El botón de pago no está disponible. Si ya pagaste, comunícate con la
          tienda antes de volver a intentarlo.
        </p>
      ) : (
        <>
          <p>
            {waiting
              ? "Confirma en tu app si aún no lo has hecho. Mantén esta página abierta y no repitas el pago."
              : "Pulsa el botón y confirma el importe en Yappy o Banco General. No compartas tu PIN."}
          </p>
          <div ref={container} />
          <small role="status">
            {slow
              ? "Aún no tenemos confirmación. Si ya pagaste, conserva el comprobante y contacta a la tienda."
              : message ||
                (waiting
                  ? outcomes.pending
                  : offline
                    ? "Yappy no está disponible en este momento."
                    : ticket.yappyStatus
                      ? outcomes[ticket.yappyStatus]
                      : "El pedido se actualizará al recibir la confirmación de Yappy.")}
          </small>
          {(retry || slow) && (
            <button
              type="button"
              className="link"
              disabled={checking}
              onClick={() => {
                setSlow(false);
                setRetry(false);
                setMessage("");
                if (waiting) pollAgain((n) => n + 1);
                else restart((n) => n + 1);
              }}
            >
              {waiting ? "Consultar estado" : "Volver a cargar Yappy"}
            </button>
          )}
        </>
      )}
    </section>
  );
}
