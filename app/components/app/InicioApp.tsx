"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { logoLiga, nombreCortoLiga, type Liga } from "@/lib/liga";
import { enlaceLiga, enlacePlataforma } from "@/lib/dominio";
import { useFavoritas } from "@/lib/favoritas";
import { fijarModoApp } from "@/lib/modo-app";

export type LigaApp = Pick<Liga, "id" | "slug" | "nombre" | "nombre_corto" | "ciudad" | "logo_url" | "color_primario">;

const sinTildes = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export default function InicioApp({
  ligas,
  favoritasIniciales,
  fijarModo,
}: {
  ligas: LigaApp[];
  favoritasIniciales: string[];
  fijarModo: boolean;
}) {
  const [busqueda, setBusqueda] = useState("");
  const { favoritas, alternar } = useFavoritas(favoritasIniciales);

  useEffect(() => {
    if (fijarModo) fijarModoApp();
  }, [fijarModo]);

  const q = sinTildes(busqueda.trim());
  const visibles = q
    ? ligas.filter((l) => sinTildes(`${l.nombre} ${l.nombre_corto ?? ""} ${l.ciudad ?? ""}`).includes(q))
    : ligas;
  const misLigas = visibles.filter((l) => favoritas.includes(l.slug));

  const tarjeta = (liga: LigaApp) => {
    const esFav = favoritas.includes(liga.slug);
    return (
      <li key={liga.id} className="relative min-w-0">
        <Link
          href={enlaceLiga(liga.slug)}
          className="flex min-h-20 items-center gap-4 rounded-2xl border border-linea bg-superficie p-4 pr-16 transition hover:bg-fondo focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-700"
          style={{ borderTop: `6px solid ${liga.color_primario}` }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element -- logos de origen variable */}
          <img src={logoLiga(liga)} alt="" className="h-14 w-14 shrink-0 object-contain" />
          <div className="min-w-0">
            <p className="truncate text-lg font-black text-tinta">{nombreCortoLiga(liga)}</p>
            {(liga.ciudad || (liga.nombre !== nombreCortoLiga(liga) && liga.nombre)) && (
              <p className="truncate text-sm text-tenue">{liga.ciudad || liga.nombre}</p>
            )}
          </div>
        </Link>
        <button
          type="button"
          onClick={() => alternar(liga.slug)}
          aria-pressed={esFav}
          aria-label={`${esFav ? "Dejar de seguir" : "Seguir"} ${nombreCortoLiga(liga)}`}
          className="absolute right-2 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full text-2xl hover:bg-fondo focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-700"
        >
          <span aria-hidden="true" className={esFav ? "text-orange-600" : "text-tenue"}>{esFav ? "★" : "☆"}</span>
        </button>
      </li>
    );
  };

  return (
    <main className="min-h-screen bg-fondo px-4 py-8">
      <div className="mx-auto max-w-3xl">
        <header className="text-center">
          {/* eslint-disable-next-line @next/next/no-img-element -- logo SVG estático */}
          <img src="/logos/5pro-sport.svg" alt="" className="mx-auto h-12 w-12" />
          <h1 className="mt-2 text-3xl font-extrabold text-tinta">5Pro Sport</h1>
          <a
            href={enlacePlataforma("/cuenta")}
            className="mt-4 inline-flex min-h-11 items-center justify-center rounded-xl border border-linea bg-superficie px-5 font-bold text-tinta transition hover:bg-fondo focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-700"
          >
            Mi cuenta
          </a>
        </header>

        <div className="mt-6">
          <label htmlFor="buscar-liga" className="sr-only">Buscar liga por nombre o ciudad</label>
          <input
            id="buscar-liga"
            type="search"
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            placeholder="Buscar liga o ciudad"
            className="min-h-12 w-full rounded-xl border border-linea bg-superficie px-4 text-tinta focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-700"
          />
        </div>

        <section className="mt-8" aria-labelledby="mis-ligas">
          <h2 id="mis-ligas" className="text-xl font-extrabold text-tinta">Mis ligas</h2>
          {misLigas.length > 0 ? (
            <ul className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">{misLigas.map(tarjeta)}</ul>
          ) : (
            <p className="mt-3 rounded-xl border border-dashed border-linea p-4 text-tenue">
              {favoritas.length > 0 && q
                ? "Ninguna de tus ligas coincide con la búsqueda."
                : "Toca la ⭐ en una liga para tenerla aquí."}
            </p>
          )}
        </section>

        <section className="mt-8" aria-labelledby="todas-ligas">
          <h2 id="todas-ligas" className="text-xl font-extrabold text-tinta">Todas las ligas</h2>
          {visibles.length > 0 ? (
            <ul className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">{visibles.map(tarjeta)}</ul>
          ) : (
            <p className="mt-3 text-tenue">No encontramos ligas con esa búsqueda.</p>
          )}
        </section>
      </div>
    </main>
  );
}
