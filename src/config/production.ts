import type { Product } from "../types";

// Solo para fichas verificadas por el servidor en una futura tienda pública.
// La demo no inyecta ofertas ficticias en el índice de búsqueda.
export function productSchema(product: Product, canonical: URL) {
  return {
    "@context": "https://schema.org",
    "@type": "Product",
    name: product.name,
    image: product.images.map((image) => new URL(image, canonical).href),
    description: product.description,
    brand: { "@type": "Brand", name: product.brand },
    sku: product.sku,
    mpn: product.mpn,
    offers: {
      "@type": "Offer",
      url: canonical.href,
      priceCurrency: "USD",
      price: product.price,
      availability:
        "https://schema.org/" + (product.stock ? "InStock" : "OutOfStock"),
    },
  };
}
