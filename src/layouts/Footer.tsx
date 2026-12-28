import { Link } from "react-router-dom";
import { issue } from "../services/api";
import { useShop, request } from "../state/store";
import { categories } from "../data/catalog";
import { pages } from "../data/content";
import { path } from "../utils";
import { adminEnabled } from "../config/shop";
import { Logo } from "../components/common";
export function Footer() {
  const s = useShop();
  return (
    <footer>
      <div className="wrap">
        <div className="footgrid">
          <div>
            <Logo />
            <p>
              Tecnología, electrónica y soluciones para hogares y empresas en
              Panamá.
            </p>
            {["Teléfono", "Correo", "Horario", "Instagram", "Facebook"].map(
              (k) =>
                s.settings[k] && (
                  <p key={k}>
                    {k} · {s.settings[k]}
                  </p>
                ),
            )}
            <Link to="/contacto">Contacto y redes sociales</Link>
          </div>
          <div>
            <b>Categorías</b>
            {categories.map((c) => (
              <Link key={c} to={path(c)}>
                {c}
              </Link>
            ))}
          </div>
          <div>
            <b>Atención al cliente</b>
            {Object.entries(pages).map(([k, v]) => (
              <Link key={k} to={"/" + k}>
                {v[0]}
              </Link>
            ))}
          </div>
          <div>
            <b>Mi Alheir</b>
            <Link to="/cuenta">Mi cuenta</Link>
            <Link to="/seguimiento">Seguimiento de pedidos</Link>
            <Link to="/empresas">Ventas corporativas</Link>
            <Link to="/blog">Blog</Link>
            {adminEnabled && <Link to="/admin">Administración</Link>}
            <b>Boletín de Alheir</b>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const form = e.currentTarget;
                try {
                  await request("Boletín", {
                    Correo: String(new FormData(form).get("email")),
                  });
                  s.notify("Solicitud de suscripción recibida");
                  form.reset();
                } catch (err) {
                  s.notify(issue(err));
                }
              }}
            >
              <input
                required
                aria-label="Correo del boletín"
                name="email"
                type="email"
                placeholder="correo@example.com"
              />
              <button className="btn">Suscribirme</button>
            </form>
          </div>
        </div>
        <p>{s.payments.join(" · ")}</p>
        <hr />
        <div className="row between flex-wrap">
          <span>
            © Proyectos Alheir. Todos los derechos reservados.
            <br />
            Diseño y desarrollo por Jey Cee.
          </span>
          <span>Catálogo de referencia · Pagos sujetos a confirmación</span>
        </div>
      </div>
    </footer>
  );
}
