import { Link } from "react-router-dom";
import { useShop } from "../state/store";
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
            {adminEnabled && <Link to="/admin">Administración demo</Link>}
            <b>Boletín de prueba</b>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                s.notify("Suscripción simulada. No enviaremos mensajes.");
                e.currentTarget.reset();
              }}
            >
              <input
                required
                aria-label="Correo de prueba"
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
          <span>
            Demostración · Precios, inventario e imágenes ilustrativos
          </span>
        </div>
      </div>
    </footer>
  );
}
