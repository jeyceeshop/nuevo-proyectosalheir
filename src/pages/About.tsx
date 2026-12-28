import { ArrowRight, ChevronRight, Eye, Target } from "lucide-react";
import { Link } from "react-router-dom";
import { pages } from "../data/content";
import "../styles/about.css";

const projects = [
  "Santa María Golf & Country Club",
  "Metro de Panamá, líneas 1 y 2",
  "Saneamiento de la Bahía",
  "Ampliación del Canal de Panamá",
  "Ampliación del Aeropuerto de Tocumen",
  "Corredor Norte",
  "Soho Mall",
  "Habilitación provisional de infraestructura para pacientes moderados de COVID-19 en el Instituto Técnico Superior del Este",
];

function StoreLink({ label = "Explorar tienda" }: { label?: string }) {
  return (
    <Link to="/catalogo" className="btn">
      {label}
      <ArrowRight aria-hidden="true" />
    </Link>
  );
}

export default function About() {
  return (
    <article className="about">
      <div className="wrap">
        <div className="crumb">
          <Link to="/">Inicio</Link>
          <ChevronRight aria-hidden="true" />
          Nosotros
        </div>
        <section className="about-intro">
          <div>
            <div className="eyebrow">Proyectos Alheir</div>
            <h1>¿Quiénes somos?</h1>
            <p>{pages.nosotros[1]}</p>
            <strong>¡Bienvenido a nuestro universo de posibilidades!</strong>
            <StoreLink label="Descubrir productos" />
          </div>
          <img
            src="/img/colaboracion.webp"
            width="1254"
            height="622"
            fetchPriority="high"
            alt="Tres colegas comparten ideas con una laptop y una tablet en la oficina"
          />
        </section>
        <section className="about-pair about-values">
          <div>
            <h2>Innovación transformadora</h2>
            <p>
              Nuestra pasión es crear soluciones electrónicas vanguardistas que
              transformen la forma en que interactuamos con el mundo.
            </p>
          </div>
          <div>
            <h2>Experiencias tecnológicas únicas</h2>
            <p>
              Desde productos innovadores hasta servicios excepcionales, estamos
              comprometidos con ofrecer experiencias tecnológicas únicas que
              inspiren el futuro.
            </p>
          </div>
        </section>
      </div>
      <section className="about-essence">
        <div className="wrap">
          <h2>Nuestra esencia</h2>
          <div className="about-pair">
            <div>
              <h3>
                <Target aria-hidden="true" />
                Misión
              </h3>
              <p>
                Liderar la vanguardia de la innovación. Nos comprometemos a
                proporcionar productos electrónicos de calidad excepcional que
                enriquezcan la vida de nuestros clientes. Al mismo tiempo, nos
                esforzamos por ser un referente en ingeniería en construcción,
                creando entornos sostenibles y transformadores. Nuestra
                dedicación es fusionar la excelencia tecnológica con el
                desarrollo consciente para construir un futuro vibrante.
              </p>
            </div>
            <div>
              <h3>
                <Eye aria-hidden="true" />
                Visión
              </h3>
              <p>
                Aspiramos a ser reconocidos como una fuerza integral en el mundo
                de la tecnología y la construcción. Nos visualizamos como
                líderes innovadores que no solo ofrecen productos electrónicos
                de última generación, sino que también influyen positivamente en
                la infraestructura y el diseño de comunidades. Buscamos
                trascender fronteras y marcar el camino hacia un futuro donde la
                tecnología y la construcción coexisten en armonía para el
                beneficio de la sociedad y el planeta.
              </p>
            </div>
          </div>
          <Link className="link" to="/catalogo">
            Explorar tienda <ArrowRight aria-hidden="true" />
          </Link>
        </div>
      </section>
      <div className="wrap">
        <section className="about-pair about-projects">
          <div>
            <h2>Nuestra trayectoria</h2>
            <p>
              Desde emblemáticos proyectos hasta contribuciones transformadoras,
              nuestra trayectoria refleja nuestro compromiso con la excelencia y
              la innovación.
            </p>
            <img
              src="/img/ingenieria.webp"
              alt="Dos profesionales de la construcción revisan una tablet frente a la bahía de Panamá"
              width="1254"
              height="622"
              loading="lazy"
            />
          </div>
          <div>
            <ul>
              {projects.map((project) => (
                <li key={project}>{project}</li>
              ))}
            </ul>
            <Link className="link" to="/catalogo">
              Descubrir productos <ArrowRight aria-hidden="true" />
            </Link>
          </div>
        </section>
        <section className="about-team">
          <h2>Nuestro equipo</h2>
          <div>
            <h3>Erika Castillo</h3>
            <p>CEO y fundadora</p>
          </div>
          <div>
            <h3>Julian Cueto</h3>
            <p>Gerente general</p>
          </div>
          <Link className="btn outlineBtn" to="/contacto">
            Contáctanos <ArrowRight aria-hidden="true" />
          </Link>
        </section>
        <section className="about-cta">
          <div>
            <h2>¡Descubre lo último en tecnología e innovación!</h2>
            <p>
              Explora nuestra colección de productos electrónicos y encuentra la
              tecnología que necesitas para tu próximo proyecto.
            </p>
          </div>
          <StoreLink />
        </section>
      </div>
    </article>
  );
}
