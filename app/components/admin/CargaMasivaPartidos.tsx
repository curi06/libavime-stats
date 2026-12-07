"use client";

import { useMemo, useState } from "react";
import { ClipboardList } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { traducirErrorPlan } from "@/lib/planes";
import { useLiga } from "@/app/components/LigaContext";
import { Aviso, Boton, Campo } from "@/app/components/ui";
import { leerCalendario, leerHora, MAX_PARTIDOS } from "@/lib/carga-partidos";

const EJEMPLO = `05/12/2026, 6:00 PM, Halcones vs Tiburones, Polideportivo Central
12/12, 7pm, Pumas - Halcones
2026-12-19	18:30	Tiburones	Pumas	Club Los Prados`;

/**
 * Carga del calendario completo: se pega una lista (WhatsApp o Excel), se
 * revisa la vista previa y se guardan los partidos correctos en la
 * temporada activa de la liga.
 */
export default function CargaMasivaPartidos({
  existentes,
  onGuardado,
}: {
  existentes: { fecha: string; local: string; visitante: string }[];
  onGuardado: () => void;
}) {
  const { liga, equipos } = useLiga();
  const [abierta, setAbierta] = useState(false);
  const [texto, setTexto] = useState("");
  const [horaDefecto, setHoraDefecto] = useState("");
  const [canchaDefecto, setCanchaDefecto] = useState("");
  const [fase, setFase] = useState<"serie_regular" | "finales">("serie_regular");
  const [guardando, setGuardando] = useState(false);
  const [mensaje, setMensaje] = useState("");
  const [error, setError] = useState("");

  const horaNormalizada = horaDefecto.trim() ? leerHora(horaDefecto) : "";
  const filas = useMemo(
    () =>
      leerCalendario(
        texto,
        // Solo equipos activos para programar partidos nuevos.
        equipos.filter((e) => e.activo !== false).map((e) => e.nombre),
        { hora: horaNormalizada ?? "", cancha: canchaDefecto.trim() },
        existentes
      ),
    [texto, equipos, horaNormalizada, canchaDefecto, existentes]
  );
  const validas = filas.filter((f) => !f.problema);
  const conProblema = filas.length - validas.length;

  async function guardar() {
    if (!validas.length) return;
    setGuardando(true);
    setError("");
    setMensaje("");

    const { data: temporada } = await supabase
      .from("admin_temporadas")
      .select("id")
      .eq("liga_id", liga.id)
      .order("activa", { ascending: false })
      .order("id", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (!temporada) {
      setGuardando(false);
      setError("La liga todavía no tiene una temporada. Créala en Temporadas.");
      return;
    }

    const { data, error: errorGuardar } = await supabase
      .from("partidos")
      .insert(
        validas.map((f) => ({
          liga_id: liga.id,
          temporada_id: temporada.id,
          equipo_local: f.local,
          equipo_visitante: f.visitante,
          fecha: f.fecha,
          hora: f.hora,
          cancha: f.cancha || null,
          estado: "Programado",
          fase,
        }))
      )
      .select("id");
    setGuardando(false);
    if (errorGuardar) {
      setError(`No se pudieron guardar: ${traducirErrorPlan(errorGuardar)}`);
      return;
    }
    setTexto(filas.filter((f) => f.problema).map((f) => f.original).join("\n"));
    setMensaje(`✅ ${data?.length ?? validas.length} partidos agregados al calendario.${conProblema ? ` Quedan ${conProblema} líneas por corregir.` : ""}`);
    onGuardado();
  }

  const fechaLegible = (f: string) => f.split("-").reverse().join("/");

  return (
    <section className="mt-6 rounded-xl border-2 border-dashed border-linea-fuerte bg-liga-suave p-4">
      <button
        type="button"
        onClick={() => setAbierta((v) => !v)}
        aria-expanded={abierta}
        className="flex w-full items-center justify-between text-left text-lg font-bold text-tinta"
      >
        <span className="flex items-center gap-2">
          <ClipboardList aria-hidden="true" className="h-5 w-5 shrink-0 text-liga" />
          Cargar el calendario completo
        </span>
        <span className="text-2xl" aria-hidden="true">{abierta ? "−" : "+"}</span>
      </button>

      {abierta && (
        <div className="mt-4 space-y-4">
          <p className="text-sm text-tenue">
            Pega el calendario desde WhatsApp o Excel: <strong>un partido por línea</strong> con
            fecha, hora, <em>Local vs Visitante</em> y cancha, separados por coma.
          </p>

          <div className="grid grid-cols-[minmax(0,1fr)] gap-3 sm:grid-cols-3">
            <Campo
              etiqueta="Hora si no se indica"
              value={horaDefecto}
              onChange={(e) => setHoraDefecto(e.target.value)}
              placeholder="6:00 PM"
              error={horaNormalizada === null ? "Hora no válida" : undefined}
            />
            <Campo etiqueta="Cancha si no se indica" value={canchaDefecto} onChange={(e) => setCanchaDefecto(e.target.value)} placeholder="Polideportivo Central" />
            <Campo etiqueta="Fase" como="select" value={fase} onChange={(e) => setFase(e.target.value as typeof fase)}>
              <option value="serie_regular">Serie regular</option>
              <option value="finales">Finales</option>
            </Campo>
          </div>

          <Campo
            etiqueta="Calendario de partidos"
            como="textarea"
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            rows={8}
            placeholder={EJEMPLO}
          />

          {filas.length > 0 && (
            <div className="rounded-xl border border-linea bg-superficie p-3">
              <p className="mb-2 text-sm font-bold text-tinta">
                Vista previa: {validas.length} listos
                {conProblema > 0 && <span className="text-amber-800"> · {conProblema} con problemas</span>}
                {filas.length >= MAX_PARTIDOS && <span> · máximo {MAX_PARTIDOS} por carga</span>}
              </p>
              <ul className="max-h-80 divide-y divide-linea overflow-y-auto text-sm">
                {filas.map((f) => (
                  <li key={f.linea} className="py-2">
                    {f.problema ? (
                      <p className="text-amber-800">
                        ⚠️ <span className="font-mono">{f.original.trim()}</span>
                        <br />
                        <span className="text-xs">{f.problema}</span>
                      </p>
                    ) : (
                      <p className="text-tinta">
                        ✅ <strong>{fechaLegible(f.fecha)}</strong> · {f.hora} · <strong>{f.local}</strong> vs{" "}
                        <strong>{f.visitante}</strong>
                        {f.cancha && ` · ${f.cancha}`}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {error && <Aviso tipo="error">{error}</Aviso>}
          {mensaje && <Aviso tipo="exito">{mensaje}</Aviso>}

          <Boton
            tamano="lg"
            disabled={!validas.length}
            cargando={guardando}
            onClick={() => void guardar()}
            className="w-full"
          >
            {`Guardar ${validas.length} partidos`}
          </Boton>
        </div>
      )}
    </section>
  );
}
