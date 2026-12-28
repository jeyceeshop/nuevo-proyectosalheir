import { initialize, remote } from "./db.js";
try {
  await initialize(remote);
  console.log(
    "Catálogo inicial preparado. Los datos existentes se conservaron.",
  );
} catch {
  console.error("Verifica el SQL instalado y las variables de Supabase.");
  process.exitCode = 1;
}
