import { useForm } from "react-hook-form";
import { schema } from "../services/fields";
export { contact, company, schema } from "../services/fields";
import type { Fields } from "../types";
import { issue } from "../services/api";
import { useState } from "react";
export function Form({
  fields,
  save,
  button = "Guardar",
  defaults = {},
}: {
  fields: string[];
  save: (v: Fields) => void | false | Promise<void | false>;
  button?: string;
  defaults?: Fields;
}) {
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<Fields>({ defaultValues: defaults });
  const [ok, O] = useState(false);
  const [error, setError] = useState("");
  return (
    <form
      className="form"
      autoComplete="off"
      onChange={() => O(false)}
      onSubmit={handleSubmit(async (v) => {
        setError("");
        O(false);
        try {
          O((await save(v)) !== false);
        } catch (err) {
          setError(issue(err));
        }
      })}
    >
      {error && (
        <p className="wide error" role="alert">
          {error}
        </p>
      )}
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
      <button disabled={isSubmitting} className="btn wide">
        {isSubmitting ? "Guardando…" : button}
      </button>
      {ok && <p className="wide">Datos guardados correctamente.</p>}
    </form>
  );
}
