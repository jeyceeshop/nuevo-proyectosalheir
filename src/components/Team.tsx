import { useState } from "react";
import {
  KeyRound,
  UserPlus,
  ShieldCheck,
  UserRoundCog,
  Power,
  History,
} from "lucide-react";
import { api, issue } from "../services/api";
import {
  modules,
  type Activity,
  type Staff,
  type Permission,
} from "../services/permissions";
import type { Office } from "../types";
import { Modal } from "./common";
import { NewPin } from "./Credentials";
type Props = {
  office: Office;
  save: (
    action: string,
    data: Record<string, unknown>,
    notice?: string,
  ) => Promise<boolean>;
};
type Editor = {
  action: "staff_create" | "staff_edit" | "staff_pin";
  person?: Staff;
};
function Permissions({ initial }: { initial: Permission[] }) {
  const [chosen, C] = useState(initial);
  return (
    <fieldset className="stack">
      <legend>Permisos individuales</legend>
      {Object.entries(modules).map(([id, label]) => {
        const k = id as Permission;
        return (
          <label className="grant" key={k}>
            <input
              type="checkbox"
              checked={chosen.includes(k)}
              name="permissions"
              value={k}
              onChange={(e) => {
                if (e.target.checked)
                  C([
                    ...new Set<Permission>([
                      ...chosen,
                      k,
                      ...(k === "payments" ? ["orders" as const] : []),
                    ]),
                  ]);
                else
                  C(
                    chosen.filter(
                      (x) => x !== k && !(k === "orders" && x === "payments"),
                    ),
                  );
              }}
            />
            {label}
          </label>
        );
      })}
    </fieldset>
  );
}
function Log({ office }: { office: Office }) {
  const [more, M] = useState<Activity[]>([]),
    [filter, F] = useState(""),
    [busy, B] = useState(false),
    [error, E] = useState(""),
    [end, D] = useState(false);
  const all = [...(office.events || []), ...more];
  return (
    <section className="deskBox stack">
      <div className="row between flex-wrap">
        <h2 className="row">
          <History />
          Historial de actividad
        </h2>
        <select
          aria-label="Filtrar por empleado"
          value={filter}
          onChange={(e) => F(e.target.value)}
        >
          <option value="">Todo el equipo</option>
          {office.team?.map((x) => (
            <option key={x.id} value={x.id}>
              {x.name}
            </option>
          ))}
        </select>
      </div>
      {all
        .filter((x) => !filter || x.employee === filter)
        .map((x) => (
          <article className="eventLine" key={x.id}>
            <div>
              <strong>{x.actor}</strong>
              <small>
                {new Date(x.created).toLocaleString("es-PA", {
                  timeZone: "America/Panama",
                })}
              </small>
            </div>
            <div>
              {x.module} · {x.action}
              <small>{x.record}</small>
            </div>
          </article>
        ))}
      {!all.some((x) => !filter || x.employee === filter) && (
        <p>Sin actividad en los registros cargados.</p>
      )}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {!end && all.length >= 100 && (
        <button
          className="link"
          disabled={busy}
          onClick={async () => {
            try {
              B(true);
              E("");
              const page = await api<Activity[]>("events", {
                before: all[all.length - 1].id,
              });
              M([...more, ...page]);
              D(page.length < 100);
            } catch (err) {
              E(issue(err));
            } finally {
              B(false);
            }
          }}
        >
          Ver actividad anterior
        </button>
      )}
    </section>
  );
}
export function Team({ office, save }: Props) {
  const [editor, edit] = useState<Editor>(),
    [error, E] = useState("");
  const person = editor?.person;
  function open(value?: Editor) {
    E("");
    edit(value);
  }
  if (!office.staff.owner) return null;
  return (
    <>
      <section className="deskBox stack">
        <div className="row between flex-wrap">
          <h2>Personas y permisos</h2>
          <button
            className="btn"
            onClick={() => open({ action: "staff_create" })}
          >
            <UserPlus />
            Añadir empleado
          </button>
        </div>
        {office.team?.map((s) => (
          <article key={s.id} className="member">
            <div className="row">
              <span className="avatar">{s.name[0].toUpperCase()}</span>
              <div>
                <strong>{s.name}</strong>
                <small>{s.department}</small>
              </div>
              <span className={s.active ? "badge" : "badge warn"}>
                {s.active ? "Activo" : "Inactivo"}
              </span>
            </div>
            {s.owner ? (
              <span className="row">
                <ShieldCheck />
                Acceso completo
              </span>
            ) : (
              <>
                <p>
                  {s.permissions.map((k) => modules[k]).join(" · ") ||
                    "Sin permisos asignados"}
                </p>
                <div className="row flex-wrap">
                  <button
                    className="link"
                    onClick={() => open({ person: s, action: "staff_edit" })}
                  >
                    <UserRoundCog />
                    Editar permisos
                  </button>
                  <button
                    className="link"
                    onClick={() => open({ person: s, action: "staff_pin" })}
                  >
                    <KeyRound />
                    Renovar PIN
                  </button>
                  <button
                    className="link"
                    onClick={() => {
                      if (
                        confirm(
                          (s.active
                            ? "¿Desactivar la cuenta y cerrar las sesiones de "
                            : "¿Activar la cuenta de ") +
                            s.name +
                            "?",
                        )
                      )
                        void save("staff_status", {
                          id: s.id,
                          version: s.version,
                          active: !s.active,
                        });
                    }}
                  >
                    <Power />
                    {s.active ? "Desactivar" : "Activar"}
                  </button>
                </div>
              </>
            )}
          </article>
        ))}
      </section>
      <Log office={office} />
      {editor && (
        <Modal
          title={
            editor.action === "staff_create"
              ? "Añadir empleado"
              : editor.action === "staff_edit"
                ? "Editar perfil y permisos"
                : "Renovar PIN"
          }
          close={() => open()}
        >
          <form
            className="stack"
            autoComplete="off"
            onSubmit={async (e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              if (f.get("pin") !== f.get("confirm"))
                return E("Los PIN no coinciden.");
              const ok = await save(
                editor.action,
                {
                  ...Object.fromEntries(f),
                  permissions: f.getAll("permissions"),
                  id: person?.id,
                  version: person?.version,
                },
                "Equipo actualizado",
              );
              if (ok) open();
              else
                E(
                  "No se guardaron los cambios. Revisa que el PIN sea único y evita secuencias.",
                );
            }}
          >
            {editor.action !== "staff_pin" ? (
              <>
                <label>
                  Nombre completo
                  <input
                    name="name"
                    defaultValue={person?.name}
                    required
                    minLength={2}
                    maxLength={100}
                  />
                </label>
                <label>
                  Cargo o departamento
                  <input
                    name="department"
                    defaultValue={person?.department}
                    required
                    minLength={2}
                    maxLength={80}
                  />
                </label>
              </>
            ) : (
              <b>{person?.name}</b>
            )}
            {editor.action !== "staff_edit" && <NewPin generate />}
            {editor.action !== "staff_pin" && (
              <Permissions initial={person?.permissions || []} />
            )}
            {person && (
              <small>Guardar cerrará las sesiones de este empleado.</small>
            )}
            {error && (
              <p role="alert" className="error">
                {error}
              </p>
            )}
            <button className="btn">
              {editor.action === "staff_create"
                ? "Crear empleado"
                : "Guardar cambios"}
            </button>
          </form>
        </Modal>
      )}
    </>
  );
}
