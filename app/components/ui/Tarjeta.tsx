import type { ReactNode } from "react";

type Props = {
  titulo?: string;
  acciones?: ReactNode;
  className?: string;
  children?: ReactNode;
};

export default function Tarjeta({ titulo, acciones, className = "", children }: Props) {
  return (
    <section className={`rounded-xl border border-linea bg-superficie p-4 md:p-6 ${className}`}>
      {(titulo || acciones) && (
        <div className="mb-4 flex items-center justify-between gap-3">
          {titulo && <h2 className="text-lg font-bold text-tinta">{titulo}</h2>}
          {acciones && <div className="ml-auto">{acciones}</div>}
        </div>
      )}
      {children}
    </section>
  );
}
