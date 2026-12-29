import { lazy, Suspense, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Routes, Route, useLocation } from "react-router-dom";

import { useShop, refresh } from "./state/store";
import { Header } from "./layouts/Header";
import { Footer } from "./layouts/Footer";
import { Cart } from "./components/Cart";
import { adminEnabled } from "./config/shop";
import { pages } from "./data/content";
import Home from "./pages/Home";
import "./styles/shop.css";
import "./styles/home.css";
import "./styles/finish.css";
const Catalog = lazy(() => import("./pages/Catalog"));
const Collection = lazy(() =>
  import("./pages/Catalog").then((m) => ({ default: m.Collection })),
);
const Product = lazy(() => import("./pages/Product"));
const Checkout = lazy(() => import("./pages/Checkout"));
const Business = lazy(() =>
  import("./pages/Checkout").then((m) => ({ default: m.Business })),
);
const Tracking = lazy(() =>
  import("./pages/Checkout").then((m) => ({ default: m.Tracking })),
);
const Admin = lazy(() => import("./pages/Admin"));
const Info = lazy(() => import("./pages/Info"));
const About = lazy(() => import("./pages/About"));
function App() {
  const { pathname, search } = useLocation(),
    s = useShop(),
    admin = (pathname === "/admin" || pathname === "/admin/") && adminEnabled;
  useEffect(() => {
    if (!s.isAdmin) return;
    const lock = () => {
      if (Date.now() >= s.adminExpiresAt) {
        useShop.setState({
          isAdmin: false,
          adminExpiresAt: 0,
          orders: [],
          quotes: [],
          requests: [],
        });
      }
    };
    const timer = setTimeout(
      lock,
      Math.max(0, s.adminExpiresAt - Date.now()) + 50,
    );
    document.addEventListener("visibilitychange", lock);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", lock);
    };
  }, [s.isAdmin, s.adminExpiresAt]);
  useEffect(() => {
    window.scrollTo(0, 0);
    const key = pathname.split("/")[1],
      product = s.products.find((p) => pathname === "/producto/" + p.id);
    const title =
      product?.name ||
      pages[key]?.[0] ||
      key.charAt(0).toUpperCase() + key.slice(1) ||
      "Unlimited Technology";
    document.title = title + " · " + s.settings.Empresa;
    document
      .querySelector('[property="og:title"]')
      ?.setAttribute("content", document.title);
    document
      .querySelector('[property="og:image"]')
      ?.setAttribute(
        "content",
        product?.images[0] ||
          (key === "nosotros" ? "/img/colaboracion.webp" : "/img/hero.webp"),
      );
    document
      .querySelector('meta[name="description"]')
      ?.setAttribute(
        "content",
        product?.description ||
          (key === "nosotros" && pages.nosotros[1]) ||
          title + " · Explora Proyectos Alheir en Panamá.",
      );
  }, [pathname]);
  return (
    <div style={{ "--blue": s.settings.Color } as React.CSSProperties}>
      {!s.online && (
        <div className="offline">
          Catálogo de muestra · Pedidos y cuentas temporalmente deshabilitados
        </div>
      )}
      {!admin && <Header />}
      <Suspense
        fallback={
          <div role="status" className="skeleton">
            Cargando…
          </div>
        }
      >
        {admin ? (
          <Admin />
        ) : (
          <main>
            <div className="transitionPage" key={pathname}>
              <Routes>
                <Route path="/" element={<Home />} />
                {["catalogo", "ofertas"].map((x) => (
                  <Route
                    key={x}
                    path={x}
                    element={
                      <Catalog key={new URLSearchParams(search).get("q")} />
                    }
                  />
                ))}
                <Route path="producto/:id" element={<Product />} />
                <Route path="comparar" element={<Collection compare />} />
                <Route path="favoritos" element={<Collection />} />
                <Route path="carrito" element={<Cart />} />
                <Route path="checkout" element={<Checkout />} />
                <Route path="checkout/centavo" element={<Checkout cent />} />
                <Route path="confirmacion/:id" element={<Tracking />} />
                <Route path="seguimiento" element={<Tracking />} />
                <Route path="nosotros" element={<About />} />
                <Route path="empresas" element={<Business />} />
                <Route path="blog/:id" element={<Info />} />
                <Route path="*" element={<Info />} />
              </Routes>
            </div>
          </main>
        )}
      </Suspense>
      {!admin && <Footer />}
      {s.panel === "cart" && <Cart drawer />}
      {s.toast && (
        <div className="toast" role="status">
          {s.toast}
        </div>
      )}
    </div>
  );
}
async function start() {
  if (/^\/admin\/yappy\/?$/.test(location.pathname) && adminEnabled) {
    const { CentavoPage } = await import("./components/Centavo");
    createRoot(document.getElementById("root")!).render(<CentavoPage />);
    return;
  }
  try {
    await refresh();
  } catch {
    useShop.setState({ online: false });
  }
  createRoot(document.getElementById("root")!).render(
    <BrowserRouter>
      <App />
    </BrowserRouter>,
  );
}
void start();
