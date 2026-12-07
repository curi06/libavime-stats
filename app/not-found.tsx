import { Balon, Boton } from "@/app/components/ui";

export default function NoEncontrada() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-fondo p-4">
      <div className="w-full max-w-md rounded-2xl border border-linea bg-superficie p-6 text-center md:p-8">
        <Balon className="mx-auto h-12 w-12 text-orange-600" />
        <h1 className="mt-3 text-2xl font-extrabold text-tinta md:text-3xl">Página no encontrada</h1>
        <p className="mt-2 text-tenue">La dirección no existe o se movió.</p>
        <div className="mt-6 flex flex-col justify-center gap-3 sm:flex-row">
          <Boton href="/">Ir al inicio</Boton>
          <Boton href="/ligas" variante="secundario">Ver ligas</Boton>
        </div>
      </div>
    </main>
  );
}
