import { defineConfig, loadEnv, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwind from "@tailwindcss/vite";
import ipn from "./api/yappy-ipn.js";
import handler from "./api/shop.js";
const attach: Plugin["configureServer"] = ({ middlewares }) => {
  middlewares.use("/api/shop", handler);
  middlewares.use("/api/yappy-ipn", ipn);
};
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), [
    "SUPABASE_",
    "ADMIN_",
    "YAPPY_",
    "PUBLIC_SITE_URL",
    "PORTAL_ENABLED",
  ]);
  for (const [k, v] of Object.entries(env)) process.env[k] ??= v;
  return {
    server: {
      cors: false,
      fs: {
        deny: [
          ".env",
          ".env.*",
          "*.{crt,pem}",
          "**/.git/**",
          "**/.private/**",
          "**/*.sqlite*",
        ],
      },
    },
    plugins: [
      react(),
      tailwind(),
      {
        name: "alheir-api",
        configureServer: attach,
        configurePreviewServer: attach,
      },
    ],
  };
});
