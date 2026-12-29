import { createServer } from "node:http";
import { existsSync } from "node:fs";
import sirv from "sirv";
import ipn from "../api/yappy-ipn.js";
import handler from "../api/shop.js";

if (!existsSync("dist/index.html"))
  throw new Error("Primero ejecuta npm run build");
const assets = sirv("dist", {
  single: true,
  etag: true,
  setHeaders(res, path) {
    if (res.hasHeader("Cache-Control")) return;
    res.setHeader(
      "Cache-Control",
      path.includes("/assets/")
        ? "public, max-age=31536000, immutable"
        : "no-cache",
    );
  },
});
const port = Number(process.env.PORT || 3000);
const server = createServer((req, res) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "same-origin");
  res.setHeader("X-Frame-Options", "DENY");
  const path = req.url?.split("?")[0];
  if (path === "/admin" || path?.startsWith("/admin/")) {
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("X-Robots-Tag", "noindex, nofollow, noarchive");
  }
  if (path === "/api/yappy-ipn") return void ipn(req, res);
  if (path === "/api/shop") return void handler(req, res);
  if (path?.startsWith("/api/")) {
    res.writeHead(404);
    return res.end();
  }
  if (!["GET", "HEAD"].includes(req.method || "")) {
    res.writeHead(405);
    return res.end();
  }
  assets(req, res);
});
server.listen(port, process.env.HOST || "127.0.0.1", () =>
  console.log("Alheir disponible en el puerto " + port),
);
