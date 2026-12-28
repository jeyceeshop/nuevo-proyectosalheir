import { preview } from "vite";
import { testDatabase } from "../tests/postgres.js";
import { createHandler } from "./handler.js";
process.env.PUBLIC_SITE_URL = "http://127.0.0.1:5194";
const db = await testDatabase();
if (!process.env.PLAYWRIGHT_PIN)
  throw Error("Falta el PIN efímero de la prueba");
await db.activate(process.env.PLAYWRIGHT_PIN);
const handler = createHandler(db.rpc);
await preview({
  configFile: false,
  envDir: false,
  preview: { host: "127.0.0.1", strictPort: true, port: 5194, cors: false },
  plugins: [
    {
      name: "api-tests",
      configurePreviewServer({ middlewares }) {
        middlewares.use("/api/shop", handler);
      },
    },
  ],
});
