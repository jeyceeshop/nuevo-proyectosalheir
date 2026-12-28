import { useState } from "react";
import { ArrowRight, Eye, EyeOff, KeyRound, Shuffle } from "lucide-react";
import { api, issue } from "../services/api";
import { refresh } from "../state/store";
import { Modal } from "./common";

function Digits({
  title,
  value,
  change,
  autoReveal = false,
}: {
  title: string;
  value: string;
  change: (pin: string) => void;
  autoReveal?: boolean;
}) {
  const [visible, show] = useState(autoReveal);
  return (
    <div className="pinField">
      <div className="row between">
        <strong>{title}</strong>
        <button
          className="reveal"
          type="button"
          aria-label={(visible ? "Ocultar " : "Mostrar ") + title}
          aria-pressed={visible}
          onClick={() => show(!visible)}
        >
          {visible ? <EyeOff /> : <Eye />}
          {visible ? "Ocultar" : "Mostrar"}
        </button>
      </div>
      <div className="pinEntry">
        <input
          aria-label={title}
          type={visible ? "text" : "password"}
          inputMode="numeric"
          autoComplete="off"
          required
          pattern="[0-9]{6}"
          minLength={6}
          maxLength={6}
          value={value}
          onChange={(e) =>
            change(e.target.value.replace(/[^0-9]/g, "").slice(0, 6))
          }
        />
        {Array.from({ length: 6 }, (_, i) => (
          <span
            key={i}
            aria-hidden="true"
            className={i === value.length ? "current" : ""}
          >
            {value[i] ? (visible ? value[i] : "●") : ""}
          </span>
        ))}
      </div>
    </div>
  );
}
export function NewPin({ generate = false }: { generate?: boolean }) {
  const [pin, setPin] = useState(""),
    [confirmation, confirm] = useState(""),
    [auto, A] = useState(0),
    [error, E] = useState(""),
    [busy, B] = useState(false);
  return (
    <div className="stack">
      {generate && (
        <button
          className="link"
          type="button"
          disabled={busy}
          onClick={async () => {
            try {
              B(true);
              E("");
              const result = await api<{ pin: string }>("generate");
              setPin(result.pin);
              confirm("");
              A((n) => n + 1);
            } catch (e) {
              E(issue(e));
            } finally {
              B(false);
            }
          }}
        >
          <Shuffle />
          Generar PIN
        </button>
      )}
      <Digits
        key={auto}
        title="Nuevo PIN"
        value={pin}
        change={setPin}
        autoReveal={!!auto}
      />
      <small>
        Usa al menos cuatro cifras distintas y evita secuencias. Guarda el PIN
        ahora. Después solo podrás renovarlo.
      </small>
      <Digits title="Confirmar PIN" value={confirmation} change={confirm} />
      <input type="hidden" name="pin" value={pin} />
      <input type="hidden" name="confirm" value={confirmation} />
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {confirmation.length === 6 && confirmation !== pin && (
        <p className="error" role="alert">
          Los PIN no coinciden.
        </p>
      )}
    </div>
  );
}
export function PinForm() {
  const [pin, setPin] = useState(""),
    [busy, B] = useState(false),
    [error, E] = useState(""),
    [mode, M] = useState<"activate" | "recover">(),
    [status, S] = useState("");
  return (
    <>
      <form
        className="stack"
        onSubmit={async (e) => {
          e.preventDefault();
          if (busy || pin.length !== 6) return;
          const input = e.currentTarget.querySelector("input");
          B(true);
          E("");
          S("");
          try {
            await api("adminLogin", { pin });
            await refresh();
          } catch (err) {
            E(issue(err));
            input?.focus();
          } finally {
            setPin("");
            B(false);
          }
        }}
      >
        <Digits
          title="PIN de administración"
          value={pin}
          change={(v) => {
            setPin(v);
            E("");
          }}
        />
        <small>Ingresa los seis dígitos de tu PIN personal.</small>
        {status && (
          <p role="status" className="notice">
            {status}
          </p>
        )}
        {!mode && error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        <button className="btn" disabled={busy || pin.length !== 6}>
          {busy ? "Verificando…" : "Entrar"}
          <ArrowRight />
        </button>
      </form>
      <button
        type="button"
        className="link ownerAccess"
        onClick={() => {
          M("activate");
          setPin("");
          E("");
          S("");
        }}
      >
        <KeyRound />
        Acceso del propietario
      </button>
      {mode && (
        <Modal
          title={
            mode === "activate" ? "Activar propietario" : "Recuperar acceso"
          }
          close={() => {
            M(undefined);
            E("");
          }}
        >
          <form
            key={mode}
            className="stack"
            autoComplete="off"
            onSubmit={async (e) => {
              e.preventDefault();
              if (busy) return;
              const data = Object.fromEntries(new FormData(e.currentTarget));
              if (data.pin !== data.confirm) return E("Los PIN no coinciden.");
              try {
                B(true);
                E("");
                await api(mode, data);
                M(undefined);
                S("PIN guardado. Inicia sesión con tu nuevo PIN.");
              } catch (err) {
                E(issue(err));
              } finally {
                B(false);
              }
            }}
          >
            <div className="tabs">
              {(["activate", "recover"] as const).map((x) => (
                <button
                  type="button"
                  key={x}
                  aria-pressed={x === mode}
                  onClick={() => {
                    M(x);
                    E("");
                  }}
                >
                  {x === "activate" ? "Activación" : "Recuperación"}
                </button>
              ))}
            </div>
            <p>
              Usa la contraseña privada y la clave de un solo uso generada en
              Supabase para este procedimiento. La clave caduca en una hora.
            </p>
            {mode === "activate" && (
              <label>
                Nombre completo
                <input name="name" required minLength={2} maxLength={100} />
              </label>
            )}
            <label>
              Contraseña privada
              <input
                name="password"
                type="password"
                required
                minLength={12}
                autoComplete="off"
              />
            </label>
            <label>
              Clave de un solo uso
              <input name="key" type="password" required autoComplete="off" />
            </label>
            <NewPin />
            {error && (
              <p className="error" role="alert">
                {error}
              </p>
            )}
            <button disabled={busy} className="btn">
              {mode === "activate"
                ? "Activar cuenta"
                : "Renovar PIN del propietario"}
            </button>
          </form>
        </Modal>
      )}
    </>
  );
}
