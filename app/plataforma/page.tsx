"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Aviso, Boton, Campo } from "@/app/components/ui";
import EnlaceInvitacion from "@/app/components/EnlaceInvitacion";

type Solicitud = {
  id: string;
  nombre_liga: string;
  slug_deseado: string | null;
  ciudad: string | null;
  contacto_nombre: string;
  contacto_correo: string;
  contacto_telefono: string | null;
  mensaje: string | null;
  estado: "pendiente" | "aprobada" | "rechazada";
  creada_en: string;
};

type LigaPanel = {
  id: string;
  slug: string;
  nombre: string;
  nombre_corto: string | null;
  ciudad: string | null;
  estado: "activa" | "pendiente" | "suspendida";
  creada_en: string;
};

type Metricas = {
  equipos: number;
  jugadores: number;
  partidos: number;
  finalizados: number;
  miembros: number;
  ultima_actividad: string | null;
};

/** "hoy", "hace 3 días", "sin actividad". */
function haceCuanto(fecha: string | null) {
  if (!fecha) return "sin actividad";
  const dias = Math.floor((Date.now() - new Date(fecha).getTime()) / 86_400_000);
  if (dias <= 0) return "hoy";
  if (dias === 1) return "ayer";
  if (dias < 30) return `hace ${dias} días`;
  const meses = Math.floor(dias / 30);
  return meses === 1 ? "hace 1 mes" : `hace ${meses} meses`;
}

const sugerirSlug = (texto: string) =>
  texto
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);

export default function PlataformaPage() {
  const [solicitudes, setSolicitudes] = useState<Solicitud[]>([]);
  const [ligas, setLigas] = useState<LigaPanel[]>([]);
  const [metricas, setMetricas] = useState<Record<string, Metricas>>({});
  const [slugs, setSlugs] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [mensaje, setMensaje] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [enlace, setEnlace] = useState<{ url: string; nombre: string; liga: string; telefono: string | null } | null>(null);

  const cargar = useCallback(async () => {
    const respuesta = await fetch("/api/plataforma", { cache: "no-store" });
    const datos = await respuesta.json().catch(() => ({}));
    if (!respuesta.ok) return setError(datos.error ?? "No se pudo cargar el panel.");
    setSolicitudes(datos.solicitudes);
    setLigas(datos.ligas);
    setMetricas(datos.metricas ?? {});
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- carga inicial desde la API
    void cargar();
  }, [cargar]);

  async function accion(cuerpo: object, exito: string, solicitud?: Solicitud) {
    setOcupado(true);
    setEnlace(null);
    setError("");
    setMensaje("");
    const respuesta = await fetch("/api/plataforma", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(cuerpo),
    });
    const datos = await respuesta.json().catch(() => ({}));
    setOcupado(false);
    if (!respuesta.ok) return setError(datos.error ?? "La operación no se pudo completar.");
    setMensaje(datos.aviso ? `${exito} ⚠️ ${datos.aviso}` : exito);
    if (datos.enlace && solicitud) {
      setEnlace({
        url: datos.enlace,
        nombre: solicitud.contacto_nombre,
        liga: solicitud.nombre_liga,
        telefono: solicitud.contacto_telefono,
      });
    }
    void cargar();
  }

  const pendientes = solicitudes.filter((s) => s.estado === "pendiente");
  const suma = (campo: keyof Omit<Metricas, "ultima_actividad">) =>
    Object.values(metricas).reduce((total, m) => total + m[campo], 0);
  const resumen = [
    { valor: ligas.filter((l) => l.estado === "activa").length, texto: "ligas activas" },
    { valor: pendientes.length, texto: "solicitudes pendientes" },
    { valor: suma("equipos"), texto: "equipos" },
    { valor: suma("jugadores"), texto: "jugadores" },
    { valor: suma("finalizados"), texto: "partidos jugados" },
  ];
  const revisadas = solicitudes.filter((s) => s.estado !== "pendiente");

  return (
    <main className="min-h-screen bg-fondo px-4 py-10">
      <div className="mx-auto max-w-5xl">
        <h1 className="text-2xl md:text-3xl font-extrabold text-tinta"><span aria-hidden="true">🏀 </span>Quinteto Pro · Plataforma</h1>
        <p className="mt-1 text-tenue">Solicitudes de ligas nuevas y estado de las ligas.</p>

        <section className="mt-6 grid grid-cols-2 gap-3 md:grid-cols-5">
          {resumen.map((r) => (
            <div key={r.texto} className="rounded-2xl border border-linea bg-superficie p-4 text-center">
              <p className="text-3xl font-extrabold text-tinta">{r.valor}</p>
              <p className="text-xs font-bold uppercase tracking-wide text-tenue">{r.texto}</p>
            </div>
          ))}
        </section>

        {error && <div className="mt-4"><Aviso tipo="error">{error}</Aviso></div>}
        {mensaje && <div className="mt-4"><Aviso tipo="exito">{mensaje}</Aviso></div>}
        {enlace && <EnlaceInvitacion enlace={enlace.url} nombre={enlace.nombre} liga={enlace.liga} telefono={enlace.telefono} />}

        <section className="mt-8">
          <h2 className="text-xl font-extrabold text-tinta">Solicitudes pendientes ({pendientes.length})</h2>
          {pendientes.length === 0 && <p className="mt-3 text-tenue">No hay solicitudes pendientes.</p>}
          <div className="mt-3 space-y-4">
            {pendientes.map((s) => {
              const slug = slugs[s.id] ?? s.slug_deseado ?? sugerirSlug(s.nombre_liga);
              return (
                <article key={s.id} className="rounded-2xl border border-linea bg-superficie p-6">
                  <div className="flex flex-col justify-between gap-2 md:flex-row">
                    <div>
                      <p className="text-xl font-extrabold text-tinta">{s.nombre_liga}</p>
                      <p className="text-sm text-tenue">
                        {s.ciudad ?? "Sin ciudad"} · {new Date(s.creada_en).toLocaleDateString("es-DO")}
                      </p>
                    </div>
                    <div className="text-sm text-tinta md:text-right">
                      <p className="font-bold">{s.contacto_nombre}</p>
                      <p>{s.contacto_correo}</p>
                      {s.contacto_telefono && <p>{s.contacto_telefono}</p>}
                    </div>
                  </div>
                  {s.mensaje && <p className="mt-3 rounded-xl bg-fondo p-3 text-tinta">{s.mensaje}</p>}
                  <div className="mt-4 flex flex-col gap-3 md:flex-row md:items-end">
                    <div className="flex-1">
                      <Campo
                        etiqueta="Dirección de la liga"
                        ayuda={`Quedará en /${slug}`}
                        value={slug}
                        onChange={(e) => setSlugs((a) => ({ ...a, [s.id]: sugerirSlug(e.target.value) }))}
                      />
                    </div>
                    <Boton
                      disabled={ocupado}
                      onClick={() => void accion({ accion: "aprobar", solicitud_id: s.id, slug }, `✅ ${s.nombre_liga} creada en /${slug}.`, s)}
                      className="bg-exito! text-white!"
                    >
                      Aprobar y crear liga
                    </Boton>
                    <Boton
                      variante="secundario"
                      disabled={ocupado}
                      onClick={() => window.confirm(`¿Rechazar la solicitud de ${s.nombre_liga}?`) && void accion({ accion: "rechazar", solicitud_id: s.id }, "Solicitud rechazada.")}
                      className="text-error!"
                    >
                      Rechazar
                    </Boton>
                  </div>
                </article>
              );
            })}
          </div>
        </section>

        <section className="mt-10">
          <h2 className="text-xl font-extrabold text-tinta">Ligas ({ligas.length})</h2>
          <div className="mt-3 overflow-hidden rounded-2xl border border-linea bg-superficie">
            <ul className="divide-y divide-linea">
              {ligas.map((l) => (
                <li key={l.id} className="flex flex-col gap-3 p-5 md:flex-row md:items-center md:justify-between">
                  <div>
                    <Link href={`/${l.slug}`} className="inline-flex min-h-11 items-center font-extrabold text-tinta hover:underline">
                      {l.nombre_corto ?? l.nombre}
                    </Link>
                    <p className="text-sm text-tenue">/{l.slug} · {l.ciudad ?? "—"}</p>
                    {metricas[l.id] && (
                      <p className="mt-1 text-sm text-tenue">
                        {metricas[l.id].equipos} equipos · {metricas[l.id].jugadores} jugadores ·{" "}
                        {metricas[l.id].finalizados}/{metricas[l.id].partidos} partidos jugados ·{" "}
                        {metricas[l.id].miembros} miembros ·{" "}
                        <span className={metricas[l.id].ultima_actividad ? "" : "font-bold text-amber-700"}>
                          {haceCuanto(metricas[l.id].ultima_actividad)}
                        </span>
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <span
                      className={`rounded-full px-3 py-1 text-xs font-extrabold ${
                        l.estado === "activa" ? "bg-green-100 text-green-800" : l.estado === "suspendida" ? "bg-red-100 text-red-800" : "bg-amber-100 text-amber-800"
                      }`}
                    >
                      {l.estado}
                    </span>
                    {l.estado === "activa" ? (
                      <Boton
                        variante="secundario"
                        disabled={ocupado}
                        onClick={() => window.confirm(`¿Suspender ${l.nombre}? Su página dejará de ser pública.`) && void accion({ accion: "estado", liga_id: l.id, estado: "suspendida" }, `${l.nombre} suspendida.`)}
                      >
                        Suspender
                      </Boton>
                    ) : (
                      <Boton
                        disabled={ocupado}
                        onClick={() => void accion({ accion: "estado", liga_id: l.id, estado: "activa" }, `${l.nombre} activada.`)}
                        className="bg-exito! text-white!"
                      >
                        Activar
                      </Boton>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {revisadas.length > 0 && (
          <section className="mt-10">
            <h2 className="text-xl font-extrabold text-tinta">Solicitudes revisadas</h2>
            <ul className="mt-3 space-y-2 text-sm text-tenue">
              {revisadas.map((s) => (
                <li key={s.id}>
                  <span aria-hidden="true">{s.estado === "aprobada" ? "✅" : "❌"}</span>{s.estado === "aprobada" ? " Aprobada:" : " Rechazada:"} {s.nombre_liga} · {s.contacto_correo}
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </main>
  );
}
