import { Link, useLocation, useParams } from "react-router-dom";
import { useState } from "react";
import { useShop } from "../state/store";
import { pages, articles } from "../data/content";
import { Page, Empty } from "../components/common";
import { Form, contact } from "../components/Forms";
import { Receipt } from "./Checkout";
import { Blog, Brands } from "./Home";
import { Grid } from "../components/Products";
import { stages } from "../config/shop";
import type { Fields } from "../types";
export function Account() {
  const s = useShop(),
    u = s.user,
    [tab, T] = useState("Mi perfil"),
    [reg, R] = useState(false);
  if (!u)
    return (
      <Page title="Mi cuenta">
        <div className="narrow stack">
          <div className="notice">
            Acceso simulado sin contraseña ni seguridad real. Usa datos
            ficticios. Los registros se comparten en este navegador.
          </div>
          {reg ? (
            <Form
              fields={contact}
              save={(user) => {
                const existing = s.users.find((x) => x.Correo === user.Correo);
                s.patch({
                  user: existing || user,
                  users: existing ? s.users : [...s.users, user],
                });
              }}
              button="Crear perfil"
            />
          ) : (
            s.users.map((user) => (
              <button
                className="btn"
                key={user.Correo}
                onClick={() => s.patch({ user })}
              >
                Entrar como {user.Nombre} · {user.Correo}
              </button>
            ))
          )}
          <button className="link" onClick={() => R(!reg)}>
            {reg ? "Iniciar sesión" : "Registro simulado"}
          </button>
        </div>
      </Page>
    );
  const sections: Record<string, string[]> = {
    "Mi perfil": ["Nombre", "Apellido", "Teléfono"],
    Direcciones: ["Provincia", "Distrito", "Dirección"],
    Facturación: ["Dirección de facturación", "Correo de facturación"],
  };
  const tabs = [
    ...Object.keys(sections),
    "Pedidos",
    "Favoritos",
    "Cotizaciones",
    "Garantías",
    "Devoluciones",
    "Soporte",
    "Notificaciones",
  ];
  const orders = s.orders.filter((t) => t.customer.Correo === u.Correo);
  function save(v: Fields) {
    const user = { ...u, ...v };
    s.patch({
      user,
      users: s.users.map((x) => (x.Correo === user.Correo ? user : x)),
    });
  }
  return (
    <Page title={"Hola, " + u.Nombre}>
      <div className="tabs">
        {tabs.map((t) => (
          <button key={t} aria-pressed={tab === t} onClick={() => T(t)}>
            {t}
          </button>
        ))}
        <button
          onClick={() => {
            s.patch({ user: null });
            T(tabs[0]);
          }}
        >
          Cerrar sesión
        </button>
      </div>
      <div className="stack" key={tab}>
        <h2>{tab}</h2>
        {sections[tab] ? (
          <Form fields={sections[tab]} defaults={u} save={save} />
        ) : tab === "Favoritos" ? (
          <Grid items={s.products.filter((p) => s.fav.includes(p.id))} />
        ) : tab === "Pedidos" || tab === "Cotizaciones" ? (
          <>
            <Link
              className="link"
              to={tab === "Pedidos" ? "/seguimiento" : "/empresas"}
            >
              {tab === "Pedidos"
                ? "Seguimiento de pedidos"
                : "Nueva cotización"}
            </Link>
            {(tab === "Pedidos" ? orders : s.quotes).map((t) => (
              <Receipt key={t.id} t={t} />
            ))}
          </>
        ) : tab === "Notificaciones" ? (
          <>
            {orders.map((t) => (
              <p key={t.id}>
                {t.id} · {stages[t.stage]}
              </p>
            ))}
            {s.requests.map((x, i) => (
              <p key={i}>{x}</p>
            ))}
            <p>Sin más notificaciones.</p>
          </>
        ) : (
          <Form
            fields={
              tab === "Soporte"
                ? ["Asunto", "Mensaje"]
                : ["Número de pedido", "Producto", "Motivo"]
            }
            save={(v) =>
              s.patch({
                requests: [
                  tab + " · " + Object.values(v).join(" · "),
                  ...s.requests,
                ],
              })
            }
          />
        )}
      </div>
    </Page>
  );
}
export default function Info() {
  const k = useLocation().pathname.split("/")[1],
    { id } = useParams(),
    s = useShop();
  if (k === "cuenta") return <Account />;
  if (k === "marcas")
    return (
      <Page title="Marcas">
        <Brands />
      </Page>
    );
  if (k === "blog" && !id)
    return (
      <Page title="Blog tecnológico">
        <Blog />
      </Page>
    );
  const data = k === "blog" && id ? articles[+id] : pages[k];
  if (!Array.isArray(data))
    return (
      <Page title="404 · Página no encontrada">
        <Empty text="El enlace no está disponible" />
      </Page>
    );
  const [title, intro, sub, text] = data;
  return (
    <Page title={title}>
      <article className="prose stack">
        {k === "blog" ? (
          <>
            <img src={"/img/" + intro + ".webp"} alt="" />
            <h2>{sub}</h2>
            <p>{text}</p>
            <h2>{data[4]}</h2>
            <p>{data[5]}</p>
            <Link className="link" to={"/catalogo?sub=" + data[6]}>
              Explorar {data[6]}
            </Link>
          </>
        ) : (
          <>
            <p>{intro}</p>
            <h2>{sub}</h2>
            <p>{text}</p>
            {k === "contacto" && (
              <>
                {["Teléfono", "Correo", "Horario", "Instagram", "Facebook"].map(
                  (a) => (
                    <span key={a}>
                      {a} · {s.settings[a] || "Por confirmar"}
                    </span>
                  ),
                )}
                <Form
                  fields={["Nombre", "Correo", "Mensaje"]}
                  save={(v) =>
                    s.patch({
                      requests: ["Contacto · " + v.Mensaje, ...s.requests],
                    })
                  }
                  button="Registrar consulta de prueba"
                />
              </>
            )}
            {["entrega", "pagos"].includes(k) && (
              <p>
                Opciones activas ·{" "}
                {s[k === "entrega" ? "delivery" : "payments"].join(", ")}
              </p>
            )}
            <div className="row flex-wrap">
              {[
                "preguntas",
                "contacto",
                "garantias",
                "entrega",
                "pagos",
                "devoluciones",
                "cuenta",
                "seguimiento",
                "empresas",
              ]
                .filter((x) => x !== k)
                .map((x) => (
                  <Link key={x} className="link" to={"/" + x}>
                    {pages[x]?.[0] ||
                      (
                        {
                          cuenta: "Mi cuenta",
                          empresas: "Empresas",
                          seguimiento: "Seguimiento",
                        } as Fields
                      )[x]}
                  </Link>
                ))}
            </div>
          </>
        )}
      </article>
    </Page>
  );
}
