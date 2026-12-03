"use client";

import { useEffect } from "react";
import { Boton } from "@/app/components/ui";

export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <main className="flex min-h-screen items-center justify-center bg-fondo p-4">
      <div className="w-full max-w-md rounded-2xl border border-linea bg-superficie p-6 text-center md:p-8">
        <p className="text-5xl" aria-hidden="true">⚠️</p>
        <h1 className="mt-3 text-2xl font-extrabold text-tinta md:text-3xl">Algo salió mal</h1>
        <p className="mt-2 text-tenue">
          No pudimos cargar esta página. Inténtalo de nuevo; si sigue fallando, avísale al administrador de la liga.
        </p>
        <div className="mt-6 flex flex-col justify-center gap-3 sm:flex-row">
          <Boton onClick={reset}>Reintentar</Boton>
          <Boton href="/" variante="secundario">Ir al inicio</Boton>
        </div>
      </div>
    </main>
  );
}
