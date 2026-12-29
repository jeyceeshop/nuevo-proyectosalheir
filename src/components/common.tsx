import { useEffect, useRef, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { Minus, Plus, X, ChevronRight } from "lucide-react";
import { useShop } from "../state/store";
export function Logo() {
  const { settings } = useShop();
  return (
    <Link to="/" className="logo" aria-label={settings.Empresa}>
      <img src={settings.Logo} width="50" height="61" alt="" />
      <span>
        {settings.Empresa === "Proyectos Alheir" ? "ALHEIR" : settings.Empresa}
        <small>UNLIMITED TECHNOLOGY</small>
      </span>
    </Link>
  );
}
export function Modal({
  title,
  close,
  children,
  center = false,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
  center?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    d.showModal();
    return () => d.close();
  }, []);
  return (
    <dialog
      aria-label={title}
      ref={ref}
      className={center ? "center" : ""}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <section>
        <div className="row between mb-5">
          <h2>{title}</h2>
          <button aria-label="Cerrar" onClick={close}>
            <X />
          </button>
        </div>
        {children}
      </section>
    </dialog>
  );
}
export function Qty({
  value,
  onChange,
  max,
}: {
  value: number;
  onChange: (q: number) => void;
  max: number;
}) {
  return (
    <div className="qty">
      <button
        type="button"
        aria-label="Reducir"
        disabled={value <= 1}
        onClick={() => onChange(value - 1)}
      >
        <Minus />
      </button>
      {value}
      <button
        type="button"
        aria-label="Aumentar"
        disabled={value >= max}
        onClick={() => onChange(value + 1)}
      >
        <Plus />
      </button>
    </div>
  );
}
export function Page({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <div className="wrap page">
      <div className="crumb">
        <Link to="/">Inicio</Link>
        <ChevronRight />
        {title}
      </div>
      <h1>{title}</h1>
      {children}
    </div>
  );
}
export function Empty({ text = "Aún no hay productos" }: { text?: string }) {
  return (
    <div className="empty">
      <h3>{text}</h3>
      <Link className="btn" to="/catalogo">
        Explorar catálogo
      </Link>
    </div>
  );
}
