export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}
export async function api<T = { ok: true }>(
  action: string,
  data: Record<string, unknown> = {},
): Promise<T> {
  let response: Response;
  try {
    response = await fetch("/api/shop", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Alheir": "1" },
      body: JSON.stringify({ ...data, action }),
      signal: AbortSignal.timeout(20000),
    });
  } catch {
    throw new ApiError(
      "No se pudo conectar con la tienda. Comprueba tu conexión.",
      0,
    );
  }
  if (!response.headers.get("content-type")?.includes("application/json"))
    throw new ApiError("La tienda está en modo de consulta.", 503);
  const result = await response.json();
  if (!response.ok)
    throw new ApiError(
      result.error || "No se pudo completar la operación.",
      response.status,
    );
  return result;
}
export const issue = (e: unknown) =>
  e instanceof Error ? e.message : "No se pudo completar la operación.";
