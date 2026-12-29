import { useEffect, useRef, useState } from "react";
import { Smartphone } from "lucide-react";
import { api, issue } from "../services/api";
import type { YappyEnvironment, YappyStatus } from "../types";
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
type WidgetProps = {
  environment: YappyEnvironment;
  enabled: boolean;
  amount: number;
  initialStatus?: YappyStatus;
  id?: string;
  billingPhone?: string;
  checkout?: (payerPhone?: string) => Promise<string | undefined>;
};
export function PaymentWidget({
  environment,
  enabled,
  id,
  amount,
  initialStatus,
  billingPhone,
  checkout,
}: WidgetProps) {
  // El pago privado no recibe un pedido ni un importe del navegador.
  const privatePayment = !checkout;
  const prepare = useRef(checkout);
  const placed = useRef(id);
  const [editedPhone, setEditedPhone] = useState<string>();
  const [starting, setStarting] = useState(false);
  useEffect(() => {
    prepare.current = checkout;
  }, [checkout]);
  const [final, setFinal] = useState("");
  const startFailure = useRef("");
  const phone = useRef<HTMLInputElement>(null);
  const container = useRef<HTMLDivElement>(null);
  const [message, setMessage] = useState("");
  const [waiting, setWaiting] = useState(initialStatus === "pending");
  const [checking, setChecking] = useState(false);
  const [cycle, restart] = useState(0);
  const [pollCycle, pollAgain] = useState(0);
  const [retry, setRetry] = useState(false);
  const [offline, setOffline] = useState(false);
  const [slow, setSlow] = useState(false);

  useEffect(() => {
    const host = container.current;
    if (!host || !enabled || final || (initialStatus === "pending" && !cycle))
      return;
    let active = true,
      locked = false,
      paymentOpened = false;

    const button = document.createElement("btn-yappy") as Widget;
    button.setAttribute("theme", privatePayment ? "blue" : "darkBlue");
    if (privatePayment) button.setAttribute("rounded", "true");
    const timeout = setTimeout(() => {
      if (!customElements.get("btn-yappy")) {
        setRetry(true);
        setMessage("No se pudo cargar el botón de Yappy.");
      }
    }, 10000);
    const online = (event: Event) =>
      setOffline((event as CustomEvent).detail === false);
    const finish = (event: Event) => {
      if (!paymentOpened) return;
      button.isButtonLoading = false;
      // El componente puede cerrarse antes de que llegue la notificación firmada.
      setMessage(
        event.type === "eventError"
          ? "El botón de Yappy informó un error. Consultando el estado de la solicitud…"
          : "Consultando el resultado del pago…",
      );
      setWaiting(true);
      pollAgain((n) => n + 1);
    };
    const start = async () => {
      if (locked) return;
      const aliasYappy = phone.current?.value
        .trim()
        .replace(/^\+507/, "")
        .replace(/[ -]/g, "");
      if (phone.current && !/^6[0-9]{7}$/.test(aliasYappy || "")) {
        button.isButtonLoading = false;
        setMessage(
          "Escribe los ocho dígitos de tu celular de Yappy, sin +507.",
        );
        phone.current?.focus();
        return;
      }
      locked = true;
      setStarting(true);
      startFailure.current = "";
      button.isButtonLoading = true;
      setMessage("Preparando el pago…");
      try {
        if (prepare.current && !placed.current) {
          placed.current = await prepare.current(aliasYappy);
          if (!active) return;
          if (!placed.current) {
            button.isButtonLoading = false;
            locked = false;
            setMessage(
              "Revisa tus datos y acepta los términos antes de pagar.",
            );
            return;
          }
        }
        const data = await api<Payment>(
          privatePayment ? "centStart" : "yappyStart",
          privatePayment
            ? { aliasYappy }
            : { id: placed.current, payerPhone: aliasYappy },
        );
        if (!active) return;
        setMessage("");
        setWaiting(true);
        paymentOpened = true;
        button.eventPayment(data);
      } catch (err) {
        if (!active) return;
        button.isButtonLoading = false;
        if (prepare.current && !placed.current) {
          locked = false;
          setMessage(issue(err));
          return;
        }
        startFailure.current =
          !privatePayment && issue(err).includes("E005")
            ? "Yappy no reconoce ese celular (E005). Corrige el número de Yappy para pagar este mismo pedido."
            : issue(err);
        setMessage(startFailure.current);
        setWaiting(true);
      } finally {
        if (active) setStarting(false);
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
  }, [enabled, environment, cycle, initialStatus, final, privatePayment]);

  useEffect(() => {
    if (!waiting || !enabled) return;
    let active = true,
      timer: number;
    const start = Date.now();
    async function poll() {
      setChecking(true);
      try {
        const { status } = await api<{
          status: YappyStatus | "ready" | "cancelled" | "aborted" | "creating";
        }>(privatePayment ? "centStatus" : "yappyStatus", {
          id: placed.current,
        });
        if (!active) return;
        if (status !== "pending" && status !== "creating") {
          if (privatePayment && status !== "ready") {
            setFinal(
              status === "aborted" || status === "cancelled"
                ? startFailure.current ||
                    "No se pudo iniciar el pago. Valida el comercio en Configuración."
                : outcomes[status],
            );
            setWaiting(false);
            return;
          }
          if (placed.current && status === "cancelled") {
            setFinal("Este pedido se canceló. No se puede volver a pagar.");
            setWaiting(false);
            return;
          }
          if (placed.current && status === "E") {
            window.location.replace("/confirmacion/" + placed.current);
            return;
          }
          if (status !== "E" && status !== "cancelled") {
            setMessage(
              startFailure.current ||
                (status === "ready" || status === "aborted"
                  ? "Puedes iniciar el pago."
                  : outcomes[status]),
            );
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
  }, [waiting, enabled, pollCycle, privatePayment]);

  if (final)
    return (
      <strong role="status">
        {final} · {usd(amount)}
      </strong>
    );
  return (
    <section className="yappyPayment stack" aria-label="Pago con Yappy">
      {privatePayment && (
        <div className="row between flex-wrap">
          <h3 className="row">
            <Smartphone />
            Yappy Comercial
          </h3>
          <strong>{usd(amount)}</strong>
        </div>
      )}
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
          {waiting ? (
            <p>
              Si Yappy muestra la solicitud como expirada, no la apruebes.
              Mantén esta página abierta y no repitas el pago.
            </p>
          ) : (
            privatePayment && (
              <p>
                Pulsa el botón y confirma el importe en Yappy o Banco General.
                No compartas tu PIN.
              </p>
            )
          )}
          {!privatePayment && !waiting && environment === "production" && (
            <label className="payerNumber">
              Celular de Yappy
              <input
                ref={phone}
                type="tel"
                inputMode="tel"
                autoComplete="off"
                placeholder="6XXX-XXXX"
                maxLength={16}
                aria-required="true"
                disabled={starting}
                value={editedPhone ?? billingPhone ?? ""}
                onChange={(e) => {
                  setEditedPhone(e.target.value);
                  setMessage("");
                }}
              />
            </label>
          )}
          {privatePayment && !waiting && (
            <label>
              Celular de Yappy
              <input
                ref={phone}
                type="tel"
                inputMode="numeric"
                autoComplete="off"
                disabled={starting}
                maxLength={8}
                placeholder="6XXXXXXX"
                pattern="6[0-9]{7}"
                required
              />
              <span className="block mt-2 font-normal">
                Usa tu propio número sin +507. Se enviará a Yappy al pulsar el
                botón.
              </span>
            </label>
          )}
          <div ref={container} />
          <small role="status">
            {slow
              ? "Aún no tenemos confirmación. Conserva el comprobante si ya pagaste y no repitas el pago."
              : message ||
                (waiting
                  ? outcomes.pending
                  : offline
                    ? "Yappy no está disponible en este momento."
                    : initialStatus && !cycle
                      ? outcomes[initialStatus]
                      : "El pedido se actualizará al recibir la confirmación de Yappy.")}
          </small>
          {(retry || slow || waiting) && (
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
