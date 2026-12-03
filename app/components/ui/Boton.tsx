"use client";

import Link from "next/link";
import type { ButtonHTMLAttributes } from "react";

type Props = ButtonHTMLAttributes<HTMLButtonElement> & {
  variante?: "primario" | "secundario" | "peligro" | "fantasma";
  tamano?: "md" | "lg";
  cargando?: boolean;
  textoCargando?: string;
  href?: string;
};

const VARIANTES = {
  primario: "bg-liga text-liga-texto hover:brightness-110 disabled:opacity-50",
  secundario:
    "border border-linea-fuerte bg-superficie text-tinta hover:bg-fondo disabled:opacity-50",
  peligro: "bg-error text-white hover:brightness-110 disabled:opacity-50",
  fantasma: "bg-transparent text-tinta hover:bg-linea disabled:opacity-50",
};

const TAMANOS = {
  md: "px-4 py-2 text-sm",
  lg: "px-6 py-3 text-base",
};

export default function Boton({
  variante = "primario",
  tamano = "md",
  cargando = false,
  textoCargando = "Guardando…",
  href,
  className = "",
  children,
  disabled,
  type = "button",
  ...resto
}: Props) {
  const clases = `inline-flex min-h-11 items-center justify-center gap-2 rounded-lg font-bold transition disabled:cursor-not-allowed ${VARIANTES[variante]} ${TAMANOS[tamano]} ${className}`;

  if (href && !cargando && !disabled) {
    return (
      <Link href={href} className={clases}>
        {children}
      </Link>
    );
  }

  return (
    <button
      {...resto}
      type={type}
      disabled={disabled || cargando}
      aria-busy={cargando || undefined}
      className={clases}
    >
      {cargando ? textoCargando : children}
    </button>
  );
}
