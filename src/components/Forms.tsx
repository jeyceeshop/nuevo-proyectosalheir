import { useForm } from "react-hook-form";
import { z } from "zod";
import type { Fields } from "../types";
import { useState } from "react";
export const company = ["Razón social", "RUC", "DV"];
export const contact = ["Nombre", "Apellido", "Correo", "Teléfono"];
export function schema(k: string) {
  const base = z.string().trim();
  if (k.includes("Correo")) return base.email("Escribe un correo válido");
  if (k === "Teléfono")
    return base.regex(
      /^(?:\+507[ -]?)?\d{3,4}[ -]?\d{4}$/,
      "Indica 7 u 8 dígitos de Panamá",
    );
  if (k === "DV") return base.regex(/^\d{2}$/, "Usa dos dígitos");
  if (k === "RUC" || k === "Documento")
    return base.regex(
      /^[A-Za-z0-9-]{5,25}$/,
      "Usa de 5 a 25 caracteres sin espacios",
    );
  if (k === "Nombre" || k === "Apellido")
    return base.regex(/^[\p{L} '.-]{2,60}$/u, "Escribe un nombre válido");
  return base.min(2, "Completa este campo").max(220, "Máximo 220 caracteres");
}
export function Form({
  fields,
  save,
  button = "Guardar",
  defaults = {},
}: {
  fields: string[];
  save: (v: Fields) => void | false;
  button?: string;
  defaults?: Fields;
}) {
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<Fields>({ defaultValues: defaults });
  const [ok, O] = useState(false);
  return (
    <form
      className="form"
      autoComplete="off"
      onChange={() => O(false)}
      onSubmit={handleSubmit((v) => {
        O(save(v) !== false);
      })}
    >
      <small className="wide">
        Demostración · Usa únicamente datos ficticios.
      </small>
      {fields.map((k) => (
        <label key={k}>
          {k}
          <input
            {...register(k, {
              validate: (v) =>
                schema(k).safeParse(v).error?.issues[0].message || true,
            })}
          />
          <small role="alert">{errors[k]?.message}</small>
        </label>
      ))}
      <button className="btn wide">{button}</button>
      {ok && (
        <p className="wide">
          Registro local completado. No se envió información.
        </p>
      )}
    </form>
  );
}
