"use client";

import { useId } from "react";
import type {
  InputHTMLAttributes,
  ReactNode,
  SelectHTMLAttributes,
  TextareaHTMLAttributes,
} from "react";

type Base = {
  etiqueta: string;
  ayuda?: string;
  error?: string;
  children?: ReactNode;
};

type Props = Base &
  (
    | ({ como?: "input" } & InputHTMLAttributes<HTMLInputElement>)
    | ({ como: "textarea" } & TextareaHTMLAttributes<HTMLTextAreaElement>)
    | ({ como: "select" } & SelectHTMLAttributes<HTMLSelectElement>)
  );

const CLASES =
  "w-full rounded-lg border border-linea-fuerte bg-superficie px-3 py-2.5 text-base text-tinta focus:border-liga disabled:opacity-60";

export default function Campo(props: Props) {
  const id = useId();
  const { etiqueta, ayuda, error, children, como = "input", ...resto } = props;
  const idAyuda = ayuda ? `${id}-ayuda` : undefined;
  const idError = error ? `${id}-error` : undefined;
  const describedby = [idAyuda, idError].filter(Boolean).join(" ") || undefined;

  // El selector de color necesita alto propio y poco relleno para que se vea
  // la muestra de color (con el relleno normal queda como una línea vacía).
  const esColor = como === "input" && (resto as InputHTMLAttributes<HTMLInputElement>).type === "color";
  const clases = esColor
    ? "h-12 w-full cursor-pointer rounded-lg border border-linea-fuerte bg-superficie p-1 focus:border-liga disabled:opacity-60"
    : CLASES;

  const comunes = {
    id,
    "aria-invalid": error ? true : undefined,
    "aria-describedby": describedby,
    className: `${clases} ${error ? "border-error" : ""}`,
  };

  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-bold text-tinta">
        {etiqueta}
      </label>
      {como === "textarea" ? (
        <textarea {...(resto as TextareaHTMLAttributes<HTMLTextAreaElement>)} {...comunes} />
      ) : como === "select" ? (
        <select {...(resto as SelectHTMLAttributes<HTMLSelectElement>)} {...comunes}>
          {children}
        </select>
      ) : (
        <input {...(resto as InputHTMLAttributes<HTMLInputElement>)} {...comunes} />
      )}
      {ayuda && (
        <p id={idAyuda} className="text-sm text-tenue">
          {ayuda}
        </p>
      )}
      {error && (
        <p id={idError} className="text-sm font-semibold text-error">
          {error}
        </p>
      )}
    </div>
  );
}
