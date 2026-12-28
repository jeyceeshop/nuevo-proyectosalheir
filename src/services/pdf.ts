import type { Ticket } from "../types";
import { taxLabel, usd } from "../utils";
import { stages } from "../config/shop";
export async function pdf(t: Ticket) {
  const { jsPDF } = await import("jspdf");
  const d = new jsPDF();
  let y = 0;
  function head() {
    d.setFillColor("#071D3B")
      .rect(0, 0, 210, 32, "F")
      .setTextColor("#ffffff")
      .setFontSize(20)
      .text("ALHEIR    /    Unlimited Technology", 14, 15);
    d.setFontSize(11).text(
      "RESUMEN   /   SIN VALIDEZ FISCAL   /   NO ACREDITA PAGO",
      14,
      25,
    );
    d.setTextColor("#071D3B");
    y = 45;
  }
  function print(text: string) {
    for (const line of d.splitTextToSize(text, 180)) {
      if (y > 280) {
        d.addPage();
        head();
      }
      d.text(line, 14, y);
      y += 7;
    }
  }
  head();
  print(
    (t.id.startsWith("COT") ? "Cotización" : "Pedido") +
      " " +
      t.id +
      "   |   " +
      t.date,
  );
  print(Object.values(t.customer).filter(Boolean).join("   /   "));
  if (!t.id.startsWith("COT"))
    print(t.cancelled ? "Pedido cancelado" : stages[t.stage]);
  y += 6;
  for (const x of t.items)
    print(
      x.qty + " x " + x.name + " " + x.variant + "   " + usd(x.price * x.qty),
    );
  y += 6;
  const v = t.totals;
  print(
    "Subtotal " +
      usd(v.subtotal) +
      "   Descuento " +
      usd(v.discount) +
      "   Envío " +
      usd(v.shipping) +
      "   " +
      taxLabel(v.taxRate) +
      " " +
      usd(v.tax),
  );
  print("Total USD " + usd(v.total));
  d.save(t.id + ".pdf");
}
