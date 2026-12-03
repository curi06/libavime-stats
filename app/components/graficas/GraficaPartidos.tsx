"use client";

import { useEffect, useRef, useState } from "react";
import { Bar, BarChart, CartesianGrid, LabelList, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

type DatoPartido = { etiqueta: string; puntos: number; rebotes: number; asistencias: number };

const SERIES = [
  { clave: "puntos", boton: "Puntos", plural: "puntos" },
  { clave: "rebotes", boton: "Rebotes", plural: "rebotes" },
  { clave: "asistencias", boton: "Asistencias", plural: "asistencias" },
] as const;

const COLOR_TEXTO = "#4a5058";
const COLOR_REJILLA = "#e3e6ea";

export default function GraficaPartidos({ datos }: { datos: DatoPartido[] }) {
  const [clave, setClave] = useState<(typeof SERIES)[number]["clave"]>("puntos");
  const [colorLiga, setColorLiga] = useState("#1e3a8a");
  const contenedor = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!contenedor.current) return;
    const valor = getComputedStyle(contenedor.current).getPropertyValue("--liga").trim();
    if (valor) setColorLiga(valor);
  }, []);

  if (datos.length === 0) return null;

  const serie = SERIES.find((s) => s.clave === clave)!;
  const promedio = datos.reduce((t, d) => t + d[clave], 0) / datos.length;
  const promedioTexto = promedio.toFixed(1);
  const resumen = `Promedio de ${promedioTexto} ${serie.plural} en ${datos.length} ${datos.length === 1 ? "partido" : "partidos"}`;
  const conEtiquetas = datos.length <= 12;
  const muchas = datos.length > 6;

  return (
    <div className="bg-superficie border border-linea rounded-xl p-4 md:p-6 mb-6">
      <h2 className="text-xl md:text-2xl font-extrabold text-tinta">Partido a partido</h2>
      <p className="mt-1 text-tenue">{resumen}</p>

      <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="Estadística a mostrar">
        {SERIES.map((s) => (
          <button
            key={s.clave}
            type="button"
            aria-pressed={clave === s.clave}
            onClick={() => setClave(s.clave)}
            className={`min-h-11 min-w-11 rounded-lg border px-4 text-sm font-bold ${
              clave === s.clave
                ? "border-liga bg-liga text-liga-texto"
                : "border-linea-fuerte bg-superficie text-tinta hover:bg-liga-suave"
            }`}
          >
            {s.boton}
          </button>
        ))}
      </div>

      <div ref={contenedor} role="img" aria-label={`${resumen}. Gráfica de barras de ${serie.plural} por partido.`} className="mt-4 h-[260px] w-full">
        <ResponsiveContainer width="100%" height={260}>
          <BarChart data={datos} margin={{ top: 20, right: 8, left: -8, bottom: muchas ? 40 : 8 }}>
            <CartesianGrid vertical={false} stroke={COLOR_REJILLA} />
            <XAxis
              dataKey="etiqueta"
              tick={{ fontSize: 12, fill: COLOR_TEXTO }}
              stroke={COLOR_REJILLA}
              interval={0}
              angle={muchas ? -35 : 0}
              textAnchor={muchas ? "end" : "middle"}
              height={muchas ? 70 : 30}
              tickFormatter={(v: string) => (v.length > 22 ? `${v.slice(0, 21)}…` : v)}
            />
            <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: COLOR_TEXTO }} stroke={COLOR_REJILLA} />
            <Tooltip
              cursor={{ fill: COLOR_REJILLA, opacity: 0.5 }}
              formatter={(valor) => [String(valor), serie.boton]}
              contentStyle={{ fontSize: 13, borderColor: COLOR_REJILLA }}
            />
            <ReferenceLine
              y={promedio}
              stroke={COLOR_TEXTO}
              strokeDasharray="4 4"
            />
            <Bar dataKey={clave} name={serie.boton} fill={colorLiga} radius={[4, 4, 0, 0]} isAnimationActive={false}>
              {conEtiquetas && <LabelList dataKey={clave} position="top" fontSize={12} fill={COLOR_TEXTO} />}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
      <p className="mt-2 flex items-center gap-2 text-sm text-tenue">
        <span aria-hidden="true" className="inline-block w-6 border-t-2 border-dashed border-tenue" />
        Promedio: {promedioTexto}
      </p>
    </div>
  );
}
