"use client";

import type { ReactNode } from "react";

type Props = {
  tipo: "exito" | "error" | "info";
  children: ReactNode;
  onCerrar?: () => void;
};

const ESTILOS = {
  exito: "border-exito bg-green-50 text-green-900",
  error: "border-error bg-red-50 text-red-900",
  info: "border-foco bg-blue-50 text-blue-900",
};

export default function Aviso({ tipo, children, onCerrar }: Props) {
  return (
    <div
      role={tipo === "error" ? "alert" : "status"}
      className={`flex items-start gap-3 rounded-lg border-l-4 px-4 py-3 text-sm font-medium ${ESTILOS[tipo]}`}
    >
      <div className="flex-1">{children}</div>
      {onCerrar && (
        <button
          type="button"
          onClick={onCerrar}
          aria-label="Cerrar aviso"
          className="-my-1 -mr-2 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-lg leading-none hover:bg-black/10"
        >
          <span aria-hidden="true">×</span>
        </button>
      )}
    </div>
  );
}
