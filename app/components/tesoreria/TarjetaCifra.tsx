import type { ReactNode } from "react";

type Props = {
  titulo: string;
  valor: ReactNode;
  detalle?: string;
  /** Resalta el valor en rojo (p. ej. un balance negativo o cuotas vencidas). */
  alerta?: boolean;
};

/** Tarjeta de una cifra del resumen de tesorería. */
export default function TarjetaCifra({ titulo, valor, detalle, alerta = false }: Props) {
  return (
    <div className="rounded-xl border border-linea bg-superficie p-4 md:p-5">
      <p className="text-sm font-bold text-tenue">{titulo}</p>
      <p className={`mt-1 break-words text-2xl font-black ${alerta ? "text-error" : "text-tinta"}`}>{valor}</p>
      {detalle && <p className="mt-1 text-sm text-tenue">{detalle}</p>}
    </div>
  );
}
