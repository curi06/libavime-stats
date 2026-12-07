"use client";

import { useMemo, useState } from "react";
import { ClipboardList } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { traducirErrorPlan } from "@/lib/planes";
import type { ResumenPlan } from "@/lib/tipos-db";
import { useLiga } from "@/app/components/LigaContext";
import { Aviso, Boton, Campo } from "@/app/components/ui";
import { leerLista, MAX_FILAS } from "@/lib/carga-jugadores";

const EJEMPLO = `Juan Pérez, 7, Base, Halcones
Pedro Ruiz, 23, Alero, Tiburones
Luis Gómez	10	Escolta	Halcones`;

/**
 * Carga de varios jugadores a la vez: se pega una lista (WhatsApp o Excel),
 * se revisa la vista previa y se guardan solo las líneas correctas.
 */
export default function CargaMasivaJugadores({
  existentes,
  onGuardado,
}: {
  existentes: { nombre: string; slug: string }[];
  onGuardado: () => void;
}) {
  const { liga, equipos } = useLiga();
  const [abierta, setAbierta] = useState(false);
  const [texto, setTexto] = useState("");
  const [equipoPorDefecto, setEquipoPorDefecto] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [mensaje, setMensaje] = useState("");
  const [error, setError] = useState("");

  const filas = useMemo(
    () => leerLista(texto, equipos.map((e) => e.nombre), equipoPorDefecto, existentes),
    [texto, equipos, equipoPorDefecto, existentes]
  );
  const validas = filas.filter((f) => !f.problema);
  const conProblema = filas.length - validas.length;

  async function guardar() {
    if (!validas.length) return;
    setGuardando(true);
    setError("");
    setMensaje("");

    // Aviso previo: la base rechazaría el lote completo si no cabe en el plan.
    const { data: resumen } = await supabase.rpc("resumen_plan", { p_liga: liga.id });
    const plan = resumen as ResumenPlan | null;
    const maximo = plan?.plan?.max_jugadores ?? null;
    if (maximo != null) {
      const ahora = Number(plan?.consumo?.jugadores ?? 0);
      const caben = Math.max(0, maximo - ahora);
      if (ahora + validas.length > maximo) {
        setGuardando(false);
        setError(
          `Tu plan permite ${maximo} jugadores activos; ahora tienes ${ahora}, caben ${caben}. Carga como máximo ${caben} o cambia de plan en Mi plan.`
        );
        return;
      }
    }

    const { data, error: errorGuardar } = await supabase
      .from("jugadores")
      .insert(
        validas.map((f) => ({
          liga_id: liga.id,
          nombre: f.nombre,
          slug: f.slug,
          numero: f.numero,
          posicion: f.posicion || null,
          equipo: f.equipo,
        }))
      )
      .select("id");
    setGuardando(false);
    if (errorGuardar) {
      setError(`No se pudieron guardar: ${traducirErrorPlan(errorGuardar)}`);
      return;
    }
    // Deja en el cuadro solo las líneas que no se guardaron, para corregirlas.
    setTexto(filas.filter((f) => f.problema).map((f) => f.original).join("\n"));
    setMensaje(`✅ ${data?.length ?? validas.length} jugadores agregados.${conProblema ? ` Quedan ${conProblema} líneas por corregir.` : ""}`);
    onGuardado();
  }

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
          Cargar varios jugadores a la vez
        </span>
        <span className="text-2xl" aria-hidden="true">{abierta ? "−" : "+"}</span>
      </button>

      {abierta && (
        <div className="mt-4 space-y-4">
          <p className="text-sm text-tenue">
            Pega la lista desde WhatsApp o Excel: <strong>un jugador por línea</strong> con nombre,
            número, posición y equipo, separados por coma (el orden del número, la posición y el
            equipo no importa).
          </p>

          <Campo
            etiqueta="Equipo para las líneas que no lo indiquen (opcional)"
            como="select"
            value={equipoPorDefecto}
            onChange={(e) => setEquipoPorDefecto(e.target.value)}
          >
            <option value="">— Ninguno —</option>
            {equipos.map((e) => (
              <option key={e.id} value={e.nombre}>{e.nombre}</option>
            ))}
          </Campo>

          <Campo
            etiqueta="Lista de jugadores"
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
                {filas.length >= MAX_FILAS && <span> · máximo {MAX_FILAS} por carga</span>}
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
                        ✅ <strong>{f.nombre}</strong>
                        {f.numero !== null && ` · #${f.numero}`}
                        {f.posicion && ` · ${f.posicion}`}
                        {` · ${f.equipo}`}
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
            {`Guardar ${validas.length} jugadores`}
          </Boton>
        </div>
      )}
    </section>
  );
}
