import { useState } from "react";
import { Check, Copy, ShieldCheck, Smartphone } from "lucide-react";
import { api, issue } from "../services/api";
import { refresh } from "../state/store";
import { outcomes, YappyButton } from "./YappyButton";
import type { Ticket, YappyEnvironment } from "../types";
import { usd } from "../utils";

function CopyValue({ label, value }: { label: string; value: string }) {
  const [status, set] = useState("");
  return (
    <div className="yappyValue">
      <div>
        <small>{label}</small>
        <strong>{value}</strong>
      </div>
      <button
        type="button"
        className="link"
        aria-label={"Copiar " + label}
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(value);
            set("Copiado");
          } catch {
            set("Copia el texto manualmente");
          }
        }}
      >
        {status === "Copiado" ? <Check /> : <Copy />}
        <span aria-live="polite">{status || "Copiar"}</span>
      </button>
    </div>
  );
}

export function YappyPayment({ ticket }: { ticket: Ticket }) {
  const [busy, B] = useState(false),
    [message, M] = useState("");
  if (!ticket.yappy || ticket.cancelled) return null;
  if (ticket.stage > 0)
    return (
      <div className="row yappyPaid">
        <ShieldCheck />
        Pago verificado por Yappy ·{" "}
        {ticket.yappyOrderId ?? ticket.yappy.reference}
      </div>
    );
  if (ticket.yappy.mode === "button")
    return (
      <YappyButton
        key={ticket.id}
        ticket={ticket}
        environment={ticket.yappy.environment}
      />
    );
  return (
    <section className="yappyPayment stack" aria-label="Pago con Yappy">
      <div className="row between flex-wrap">
        <h3 className="row">
          <Smartphone />
          Yappy Comercial
        </h3>
        <strong>{usd(ticket.totals.total)}</strong>
      </div>
      <p>
        En Yappy, busca el comercio en el directorio. Confirma el destinatario y
        escribe la referencia exacta en el mensaje del pago.
      </p>
      <CopyValue label="Alias del comercio" value={ticket.yappy.alias} />
      <CopyValue label="Referencia del pedido" value={ticket.yappy.reference} />
      <button
        type="button"
        className="btn"
        disabled={busy}
        onClick={async () => {
          B(true);
          M("");
          try {
            const { paid } = await api<{ paid: boolean }>("yappyVerify", {
              id: ticket.id,
            });
            if (paid) await refresh();
            else
              M(
                "Aún no encontramos el abono. Si ya pagaste, espera unos minutos y vuelve a verificar. No repitas el pago.",
              );
          } catch (err) {
            M(issue(err) + " Si ya pagaste, no vuelvas a enviar dinero.");
          } finally {
            B(false);
          }
        }}
      >
        <ShieldCheck />
        {busy ? "Consultando Yappy…" : "Ya pagué, verificar pago"}
      </button>
      <small role="status">
        {message || "Verificar consulta el movimiento y no genera cargos."}
      </small>
    </section>
  );
}

type CheckPayment = (
  action: string,
  data: Record<string, unknown>,
  notice?: string,
) => Promise<boolean>;
export function YappyReview({
  ticket,
  save,
  allowed,
}: {
  ticket: Ticket;
  save: CheckPayment;
  allowed: boolean;
}) {
  if (!ticket.yappy || ticket.cancelled) return null;
  return (
    <section className="yappyPayment stack">
      <strong>
        Yappy Comercial ·{" "}
        {ticket.stage ? "Pago verificado" : "Pendiente de verificación"}
      </strong>
      <p>
        {ticket.yappy.mode === "button" ? "Botón de pago" : ticket.yappy.alias}{" "}
        · {ticket.yappyOrderId ?? ticket.yappy.reference} ·{" "}
        {usd(ticket.totals.total)}
      </p>
      {ticket.yappy.mode === "button" && !ticket.stage && (
        <small>
          {ticket.yappyStatus
            ? outcomes[ticket.yappyStatus]
            : "El comprador aún no inició el pago."}{" "}
          La confirmación es automática.
        </small>
      )}
      {ticket.yappy.mode !== "button" && allowed && !ticket.stage && (
        <form
          className="stack"
          onSubmit={async (e) => {
            e.preventDefault();
            const transaction = String(
              new FormData(e.currentTarget).get("transaction") || "",
            ).trim();
            await save(
              "yappyVerify",
              { id: ticket.id, ...(transaction && { transaction }) },
              "Pago verificado por Yappy",
            );
          }}
        >
          <label>
            ID de transacción en Yappy (opcional)
            <input
              type="text"
              name="transaction"
              maxLength={128}
              placeholder="Buscar por referencia si se deja vacío"
              autoComplete="off"
            />
          </label>
          <button className="btn">
            <ShieldCheck />
            Verificar pago
          </button>
          <small>
            Solo se confirmará si coinciden el comercio, la referencia y el
            importe.
          </small>
        </form>
      )}
    </section>
  );
}

export function YappySettings({
  enabled,
  offered,
  environment,
}: {
  environment: YappyEnvironment | null;
  enabled: boolean;
  offered: boolean;
}) {
  const [busy, B] = useState(false),
    [message, M] = useState("");
  return (
    <section className="deskBox stack">
      <div className="row between flex-wrap">
        <h3>Yappy Comercial</h3>
        <span className={enabled && offered ? "badge" : "badge warn"}>
          {!offered
            ? "Oculto en la tienda"
            : environment
              ? environment === "production"
                ? "Botón de pago"
                : "Botón de pago · Pruebas"
              : enabled
                ? "Verificación por referencia"
                : "Coordinación manual"}
        </span>
      </div>
      <p>
        {environment
          ? "Valida el comercio y el dominio con Yappy. Esta consulta no genera cobros."
          : "Comprueba si el servidor puede consultar el alias del comercio en el directorio de Yappy. Esta consulta no genera cobros."}
      </p>
      <button
        className="link"
        disabled={busy}
        onClick={async () => {
          B(true);
          M("");
          try {
            const result = await api<{
              alias?: string;
              environment?: YappyEnvironment;
            }>("yappyCheck");
            M(
              result.environment
                ? "Comercio validado. Falta comprobar el pago y la notificación en Yappy."
                : "Conexión verificada. Alias del comercio: " + result.alias,
            );
          } catch {
            M(
              environment
                ? "No se pudo validar el botón. Revisa las credenciales, el dominio y la actualización 004 de Supabase."
                : "No se pudo verificar el directorio. Revisa la configuración de Yappy en el servidor y la actualización 003 de Supabase.",
            );
          } finally {
            B(false);
          }
        }}
      >
        <ShieldCheck />
        {busy ? "Consultando…" : "Comprobar conexión"}
      </button>
      {message && <p role="status">{message}</p>}
    </section>
  );
}
