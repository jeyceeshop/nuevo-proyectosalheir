import { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, LockKeyhole, ShieldCheck } from "lucide-react";
import { api, issue } from "../services/api";
import { useShop, refresh, logout } from "../state/store";
import { contact } from "../services/fields";
import { Logo } from "./common";

import { PinForm } from "./Credentials";
export function Access({ admin = false }: { admin?: boolean }) {
  const { online, user } = useShop();
  const [register, setRegister] = useState(false),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const Container = admin ? "main" : "section";
  return (
    <Container className={"access " + (admin ? "staff" : "")}>
      <div className="accessCard">
        <div className="accessIntro">
          {admin && <Logo />}
          <span className="eyebrow">
            {admin ? "Panel de gestión" : "Mi Alheir"}
          </span>
          <h1>
            {admin
              ? "Administración"
              : register
                ? "Crea tu cuenta"
                : "Mi cuenta"}
          </h1>
          <p>
            {admin
              ? "Gestiona el catálogo, consulta los pedidos y atiende a tus clientes."
              : "Consulta tus pedidos y cotizaciones desde cualquier dispositivo."}
          </p>
          <span className="row">
            <ShieldCheck /> Acceso privado
          </span>
        </div>
        <div className="stack">
          <h2>{register ? "Tus datos" : "Iniciar sesión"}</h2>
          {!online ? (
            <p>Conexión con el servidor pendiente.</p>
          ) : user ? (
            <>
              <p>Esta cuenta no tiene permisos de administración.</p>
              <button className="btn" onClick={logout}>
                Cerrar sesión
              </button>
            </>
          ) : admin ? (
            <PinForm />
          ) : (
            <>
              <form
                className="stack"
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (busy) return;
                  const f = new FormData(e.currentTarget);
                  const { password, ...profile } = Object.fromEntries(
                    f.entries(),
                  );
                  setError("");
                  setBusy(true);
                  try {
                    await api(register ? "register" : "login", {
                      profile,
                      email: profile.Correo,
                      password,
                    });
                    await refresh();
                  } catch (err) {
                    setError(issue(err));
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                {(register ? contact : ["Correo"]).map((k) => (
                  <label key={k}>
                    {k}
                    <input
                      required
                      name={k}
                      type={
                        k === "Correo"
                          ? "email"
                          : k === "Teléfono"
                            ? "tel"
                            : "text"
                      }
                      autoComplete={
                        k === "Correo"
                          ? "username"
                          : k === "Nombre"
                            ? "given-name"
                            : k === "Apellido"
                              ? "family-name"
                              : "tel"
                      }
                    />
                  </label>
                ))}
                <label>
                  Contraseña
                  <input
                    required
                    name="password"
                    type="password"
                    autoComplete={
                      register ? "new-password" : "current-password"
                    }
                    minLength={10}
                    maxLength={128}
                  />
                </label>
                {register && <small>Usa al menos 10 caracteres.</small>}
                {error && (
                  <p className="error" role="alert">
                    {error}
                  </p>
                )}
                <button disabled={busy} className="btn">
                  {busy ? "Verificando…" : register ? "Crear cuenta" : "Entrar"}
                  <ArrowRight />
                </button>
              </form>
              {!admin && (
                <button
                  className="link"
                  onClick={() => {
                    setRegister(!register);
                    setError("");
                  }}
                >
                  {register ? "Ya tengo cuenta" : "Crear una cuenta"}
                </button>
              )}
            </>
          )}
          {admin ? (
            <Link className="link" to="/">
              Volver a la tienda
            </Link>
          ) : (
            <small className="row">
              <LockKeyhole />
              Tu contraseña es personal. No la compartas.
            </small>
          )}
        </div>
      </div>
    </Container>
  );
}
