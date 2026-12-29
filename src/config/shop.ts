import type { Banner, Fields } from "../types";
export const banners: Banner[] = [
  [
    "Tecnología que impulsa tus ideas.",
    "Explorar laptops",
    "/catalogo?sub=Laptops",
    "hero",
    "Computación premium",
  ],
  [
    "Tu próximo nivel comienza aquí.",
    "Explorar gaming",
    "/catalogo?cat=Gaming",
    "b1",
    "Universo gaming",
  ],
  [
    "Sonido que se siente.",
    "Descubrir audio",
    "/catalogo?cat=Audio",
    "b2",
    "Audio premium",
  ],
  [
    "Más productividad para tu empresa.",
    "Ver soluciones",
    "/empresas",
    "b3",
    "Alheir empresas",
  ],
  [
    "Conecta todo tu mundo.",
    "Ver redes",
    "/catalogo?cat=Redes",
    "b4",
    "Conectividad",
  ],
].map(([title, cta, to, img, tag]) => ({
  title,
  cta,
  to,
  img: "/img/" + img + ".webp",
  tag,
  active: true,
}));
export const settings: Fields = {
  Empresa: "Proyectos Alheir",
  Logo: "/bird.svg",
  Color: "#0053bf",
  Teléfono: "",
  Correo: "",
  Horario: "",
  Instagram: "",
  Facebook: "",
  Entrega: "Retiro o envío a domicilio",
  Pago: "Yappy, tarjeta y más",
  Atención: "Te ayudamos a elegir",
  Garantía: "Respaldo para tu compra",
  Impuesto: "7",
  Envío: "5",
};
export const delivery = ["Retiro en tienda", "Entrega a domicilio"];
export const payments = [
  "Yappy",
  "Tarjeta BAC Credomatic",
  "Transferencia bancaria",
  "Pago al retirar",
];
export const stages = [
  "Pedido recibido",
  "Pago confirmado",
  "En preparación",
  "En camino",
  "Entregado",
];
export const adminEnabled = import.meta.env?.VITE_ADMIN !== "false";

// El enlace público reserva una sola unidad, sin mezclarla con el carrito.
export const centProductId = "ALH-YAPPY-01";
export const centCheckout = "/checkout/centavo";
export const centDelivery = "Sin envío";
