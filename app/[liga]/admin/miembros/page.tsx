"use client";

import { useCallback, useEffect, useState } from "react";
import { useLiga } from "@/app/components/LigaContext";
import { SoloLectura, useRol } from "@/app/components/admin/RolContext";
import EnlaceInvitacion from "@/app/components/EnlaceInvitacion";
import { Aviso, Boton, Campo, TituloPagina } from "@/app/components/ui";
import { nombreRol } from "@/lib/planes";
import { supabase } from "@/lib/supabase";

type Miembro = {
  usuario_id: string;
  nombre: string | null;
  correo: string | null;
  rol: "Administrador" | "Planilla" | "Consulta" | "Entrenador" | "Tesorero" | "Asistencia";
  puede_planilla: boolean;
  equipo_id?: number | null;
  activo: boolean;
  acceso_heredado?: boolean;
  rol_heredado?: string | null;
  correo_respaldo?: boolean;
};

type SoloAnterior = { nombre: string | null; correo: string | null; rol: string | null };

const AVISO_HEREDADO =
  "En LIBAVIME esta persona conserva acceso por el sistema anterior (admin_usuarios) hasta que se retire allí. ¿Continuar?";

const DESCRIPCION_ROL = {
  Administrador: "Todo: equipos, jugadores, partidos, diseños, miembros y configuración.",
  Planilla: "Registra estadísticas y marcadores en la planilla.",
  Consulta: "Solo puede ver el panel.",
  Entrenador: "Ve su equipo, los partidos y las estadísticas; solo edita la foto, el número y la posición de sus jugadores.",
  Tesorero: "Maneja cuentas, cuotas, pagos, ingresos y egresos.",
  Asistencia: "Maneja integrantes, actividades y asistencias.",
} as const;

export default function MiembrosPage() {
  const { liga, nombre: nombreLiga, equipos } = useLiga();
  const { esAdministrador } = useRol();
  const [miembros, setMiembros] = useState<Miembro[]>([]);
  const [yo, setYo] = useState("");
  const [soloAnterior, setSoloAnterior] = useState<SoloAnterior[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState("");
  const [mensaje, setMensaje] = useState("");
  const [nuevo, setNuevo] = useState({ nombre: "", correo: "", rol: "Planilla" as Miembro["rol"], equipo_id: "" });
  const [aEntrenador, setAEntrenador] = useState<{ id: string; equipo: string } | null>(null);
  const [incluyeEntrenadores, setIncluyeEntrenadores] = useState(true);
  const [incluyeTesoreria, setIncluyeTesoreria] = useState(true);
  const equiposActivos = equipos.filter((e) => e.activo !== false);
  const [enviando, setEnviando] = useState(false);
  const [enlace, setEnlace] = useState<{ url: string; nombre: string } | null>(null);

  const api = `/api/ligas/miembros?liga=${liga.slug}`;

  // Si el plan no incluye entrenadores, la opción aparece deshabilitada.
  useEffect(() => {
    let vigente = true;
    void supabase.rpc("funciones_liga", { p_liga: liga.id }).then(({ data }) => {
      if (!vigente || !Array.isArray(data)) return;
      setIncluyeEntrenadores((data as string[]).includes("entrenadores"));
      setIncluyeTesoreria((data as string[]).includes("tesoreria"));
    });
    return () => {
      vigente = false;
    };
  }, [liga.id]);

  const cargar = useCallback(async () => {
    setCargando(true);
    const respuesta = await fetch(api, { cache: "no-store" });
    const datos = await respuesta.json().catch(() => ({}));
    if (!respuesta.ok) setError(datos.error ?? "No se pudieron cargar los miembros.");
    else {
      setMiembros(datos.miembros);
      setYo(datos.yo);
      setSoloAnterior(datos.solo_sistema_anterior ?? []);
    }
    setCargando(false);
  }, [api]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- carga inicial desde la API
    void cargar();
  }, [cargar]);

  async function llamar(metodo: "POST" | "PATCH" | "DELETE", cuerpo?: object, extra = "") {
    setError("");
    setMensaje("");
    const respuesta = await fetch(api + extra, {
      method: metodo,
      headers: { "Content-Type": "application/json" },
      body: cuerpo ? JSON.stringify(cuerpo) : undefined,
    });
    const datos = await respuesta.json().catch(() => ({}));
    if (!respuesta.ok) {
      setError(datos.error ?? "La operación no se pudo completar.");
      return null;
    }
    return datos;
  }

  async function invitar(e: React.FormEvent) {
    e.preventDefault();
    setEnviando(true);
    setEnlace(null);
    if (nuevo.rol === "Entrenador" && !nuevo.equipo_id) {
      setEnviando(false);
      setError("Elige el equipo del entrenador.");
      return;
    }
    const datos = await llamar("POST", {
      ...nuevo,
      equipo_id: nuevo.rol === "Entrenador" ? Number(nuevo.equipo_id) : undefined,
    });
    setEnviando(false);
    if (!datos) return;
    if (datos.enlace) {
      setEnlace({ url: datos.enlace, nombre: nuevo.nombre });
      setMensaje(`✅ ${nuevo.nombre} fue agregado a ${nombreLiga}. Falta que cree su contraseña.`);
    } else {
      setMensaje(
        datos.invitado
          ? `Invitación enviada a ${nuevo.correo}. Recibirá un correo para crear su contraseña.`
          : `✅ ${nuevo.nombre} ya tenía cuenta: se agregó a ${nombreLiga}.`
      );
    }
    setNuevo({ nombre: "", correo: "", rol: "Planilla", equipo_id: "" });
    void cargar();
  }

  async function cambiarRol(m: Miembro, rol: Miembro["rol"], equipoId?: number) {
    if (rol === "Entrenador" && !equipoId) {
      setError("Elige primero el equipo del entrenador.");
      return;
    }
    const cuerpo =
      rol === "Entrenador"
        ? { usuario_id: m.usuario_id, rol, equipo_id: equipoId }
        : { usuario_id: m.usuario_id, rol, puede_planilla: rol !== "Consulta" && rol !== "Tesorero" && rol !== "Asistencia" };
    if (await llamar("PATCH", cuerpo)) {
      setMensaje(`Rol de ${m.nombre ?? m.correo} actualizado a ${nombreRol(rol)}.`);
      void cargar();
    }
  }

  async function cambiarEquipo(m: Miembro, equipoId: number) {
    if (await llamar("PATCH", { usuario_id: m.usuario_id, equipo_id: equipoId })) {
      setMensaje(`Equipo de ${m.nombre ?? m.correo} actualizado.`);
      void cargar();
    }
  }

  const nombreEquipo = (id: number | null | undefined) => equipos.find((e) => e.id === id)?.nombre ?? "Sin equipo";

  const rolNoDisponible = (r: string) =>
    (r === "Entrenador" && !incluyeEntrenadores) || ((r === "Tesorero" || r === "Asistencia") && !incluyeTesoreria);

  const opcionesRol = (r: string) => (
    <option key={r} value={r} disabled={rolNoDisponible(r)}>
      {nombreRol(r)}
      {rolNoDisponible(r) ? " (Disponible en Quinteto Liga Pro)" : ""}
    </option>
  );

  const conAccesoAnterior = (m: Miembro) => Boolean(m.acceso_heredado || m.correo_respaldo);

  async function cambiarActivo(m: Miembro) {
    if (m.activo) {
      const texto = conAccesoAnterior(m)
        ? `¿Desactivar a ${m.nombre ?? m.correo}?\n\n${AVISO_HEREDADO}`
        : `¿Desactivar a ${m.nombre ?? m.correo} en ${nombreLiga}?`;
      if (!window.confirm(texto)) return;
    }
    if (await llamar("PATCH", { usuario_id: m.usuario_id, activo: !m.activo })) {
      setMensaje(`${m.nombre ?? m.correo} fue ${m.activo ? "desactivado" : "reactivado"}.`);
      void cargar();
    }
  }

  async function quitar(m: Miembro) {
    const texto = conAccesoAnterior(m)
      ? `¿Quitar a ${m.nombre ?? m.correo} de ${nombreLiga}?\n\n${AVISO_HEREDADO}`
      : `¿Quitar a ${m.nombre ?? m.correo} de ${nombreLiga}?`;
    if (!window.confirm(texto)) return;
    if (await llamar("DELETE", undefined, `&usuario=${m.usuario_id}`)) {
      setMensaje(`${m.nombre ?? m.correo} ya no forma parte de la liga.`);
      void cargar();
    }
  }

  return (
    <div className="mx-auto max-w-4xl">
      <TituloPagina subtitulo="Quién puede administrar la liga y llevar la planilla.">
        Miembros de {nombreLiga}
      </TituloPagina>

      <SoloLectura />

      {esAdministrador && (
      <form onSubmit={invitar} className="rounded-xl border border-linea bg-superficie p-4 md:p-6">
        <h2 className="text-lg font-bold text-tinta">Invitar a una persona</h2>
        <div className={`mt-4 grid gap-4 ${nuevo.rol === "Entrenador" ? "md:grid-cols-2" : "md:grid-cols-3"}`}>
          <Campo etiqueta="Nombre" value={nuevo.nombre} onChange={(e) => setNuevo({ ...nuevo, nombre: e.target.value })} required maxLength={120} />
          <Campo etiqueta="Correo" type="email" value={nuevo.correo} onChange={(e) => setNuevo({ ...nuevo, correo: e.target.value })} required />
          <Campo etiqueta="Rol" como="select" value={nuevo.rol} onChange={(e) => setNuevo({ ...nuevo, rol: e.target.value as Miembro["rol"] })}>
            {Object.keys(DESCRIPCION_ROL).map(opcionesRol)}
          </Campo>
          {nuevo.rol === "Entrenador" && (
            <Campo etiqueta="Equipo" como="select" value={nuevo.equipo_id} onChange={(e) => setNuevo({ ...nuevo, equipo_id: e.target.value })} required>
              <option value="">Selecciona el equipo</option>
              {equiposActivos.map((e) => <option key={e.id} value={e.id}>{e.nombre}</option>)}
            </Campo>
          )}
        </div>
        <p className="mt-2 text-sm text-tenue">{DESCRIPCION_ROL[nuevo.rol]}</p>
        {!incluyeEntrenadores && <p className="mt-1 text-sm text-tenue">Entrenador: disponible en Quinteto Liga Pro.</p>}
        {!incluyeTesoreria && <p className="mt-1 text-sm text-tenue">Tesorero y Asistencia: disponibles en Quinteto Liga Pro.</p>}
        <Boton type="submit" cargando={enviando} textoCargando="Enviando…" className="mt-4">
          Invitar
        </Boton>
      </form>
      )}

      {error && <div className="mt-4"><Aviso tipo="error">{error}</Aviso></div>}
      {mensaje && <div className="mt-4"><Aviso tipo="exito">{mensaje}</Aviso></div>}
      {enlace && <EnlaceInvitacion enlace={enlace.url} nombre={enlace.nombre} liga={nombreLiga} />}

      <section className="mt-6 overflow-hidden rounded-xl border border-linea bg-superficie">
        {cargando ? (
          <p className="p-6 text-tenue">Cargando miembros…</p>
        ) : miembros.length === 0 ? (
          <p className="p-6 text-tenue">Aún no hay miembros registrados.</p>
        ) : (
          <ul className="divide-y divide-linea">
            {miembros.map((m) => (
              <li key={m.usuario_id} className="flex flex-col gap-3 p-5 md:flex-row md:items-center md:justify-between">
                <div>
                  <p className="font-bold text-tinta">
                    {m.nombre ?? "Sin nombre"} {m.usuario_id === yo && <span className="text-sm font-bold text-tenue">(tú)</span>}
                    {!m.activo && <span className="ml-2 rounded bg-linea px-2 py-0.5 text-xs font-bold text-tenue">inactivo</span>}
                  </p>
                  <p className="text-sm text-tenue">{m.correo}</p>
                  {m.rol === "Entrenador" && (
                    <p className="text-sm font-bold text-tenue">Equipo: {nombreEquipo(m.equipo_id)}</p>
                  )}
                  {conAccesoAnterior(m) && (
                    <span className="mt-1 inline-block rounded bg-amber-100 px-2 py-0.5 text-xs font-bold text-amber-900">
                      Acceso también por el sistema anterior
                    </span>
                  )}
                </div>
                {!esAdministrador && <span className="text-sm font-bold text-tenue">{nombreRol(m.rol)}</span>}
                {esAdministrador && (
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label={`Rol de ${m.nombre ?? m.correo}`}
                    className="min-h-11 rounded-lg border border-linea-fuerte bg-superficie px-2 text-sm font-bold text-tinta"
                    value={m.rol}
                    onChange={(e) => {
                      const nuevoRol = e.target.value as Miembro["rol"];
                      // Para pasar a Entrenador primero se elige el equipo.
                      if (nuevoRol === "Entrenador") setAEntrenador({ id: m.usuario_id, equipo: "" });
                      else {
                        setAEntrenador(null);
                        void cambiarRol(m, nuevoRol);
                      }
                    }}
                  >
                    {Object.keys(DESCRIPCION_ROL).map(opcionesRol)}
                  </select>
                  {aEntrenador?.id === m.usuario_id && (
                    <>
                      <select
                        aria-label={`Equipo para ${m.nombre ?? m.correo}`}
                        className="min-h-11 rounded-lg border border-linea-fuerte bg-superficie px-2 text-sm font-bold text-tinta"
                        value={aEntrenador.equipo}
                        onChange={(e) => setAEntrenador({ id: m.usuario_id, equipo: e.target.value })}
                      >
                        <option value="">Elige el equipo</option>
                        {equiposActivos.map((e) => <option key={e.id} value={e.id}>{e.nombre}</option>)}
                      </select>
                      <Boton
                        onClick={() => {
                          const equipo = Number(aEntrenador.equipo);
                          setAEntrenador(null);
                          void cambiarRol(m, "Entrenador", equipo || undefined);
                        }}
                      >
                        Hacer entrenador
                      </Boton>
                      <Boton variante="secundario" onClick={() => setAEntrenador(null)}>
                        Cancelar
                      </Boton>
                    </>
                  )}
                  {m.rol === "Entrenador" && (
                    <select
                      aria-label={`Equipo de ${m.nombre ?? m.correo}`}
                      className="min-h-11 rounded-lg border border-linea-fuerte bg-superficie px-2 text-sm font-bold text-tinta"
                      value={m.equipo_id ?? ""}
                      onChange={(e) => void cambiarEquipo(m, Number(e.target.value))}
                    >
                      {m.equipo_id == null && <option value="">Elige el equipo</option>}
                      {equiposActivos.map((e) => <option key={e.id} value={e.id}>{e.nombre}</option>)}
                      {m.equipo_id != null && !equiposActivos.some((e) => e.id === m.equipo_id) && (
                        <option value={m.equipo_id}>{nombreEquipo(m.equipo_id)}</option>
                      )}
                    </select>
                  )}
                  <Boton variante="secundario" onClick={() => void cambiarActivo(m)}>
                    {m.activo ? "Desactivar" : "Reactivar"}
                  </Boton>
                  <Boton variante="peligro" onClick={() => void quitar(m)}>
                    Quitar
                  </Boton>
                </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      {soloAnterior.length > 0 && (
        <section className="mt-6 rounded-xl border border-amber-200 bg-amber-50 p-4 md:p-6">
          <h2 className="text-lg font-bold text-amber-900">Con acceso por el sistema anterior, sin membresía aquí</h2>
          <ul className="mt-3 space-y-1 text-sm text-amber-900">
            {soloAnterior.map((a, i) => (
              <li key={`${a.correo}-${i}`}>
                <span className="font-bold">{a.nombre ?? "Sin nombre"}</span> · {a.correo} · {a.rol ? nombreRol(a.rol) : a.rol}
              </li>
            ))}
          </ul>
          <p className="mt-3 text-sm font-bold text-amber-900">
            Quitar o desactivar desde esta pantalla no les retira ese acceso. La transición está pendiente de autorización de EMMI.
          </p>
        </section>
      )}
    </div>
  );
}
