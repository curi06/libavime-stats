"use client";

import { Trash2 } from "lucide-react";
import { type FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { useLiga } from "@/app/components/LigaContext";
import { useRol } from "@/app/components/admin/RolContext";
import NavTesoreria from "@/app/components/tesoreria/NavTesoreria";
import TarjetaCifra from "@/app/components/tesoreria/TarjetaCifra";
import { Aviso, Boton, Campo, Tarjeta, TituloPagina } from "@/app/components/ui";
import { traerTodo } from "@/lib/paginar";
import { traducirErrorPlan } from "@/lib/planes";
import { supabase } from "@/lib/supabase";
import { puedeEscribir, puedeVer, TIPOS_INTEGRANTE } from "@/lib/tesoreria";
import type { AdminIntegranteBD } from "@/lib/tipos-db";

type Mensaje = { tipo: "exito" | "error"; texto: string } | null;
type Errores = Partial<Record<"nombre" | "apellido", string>>;
type Jugador = { id: number; nombre: string };

const nombreDe = (i: Pick<AdminIntegranteBD, "nombre" | "apellido">) => `${i.nombre} ${i.apellido || ""}`.trim();

export default function IntegrantesPage() {
  const { liga } = useLiga();
  const { rolTesoreria } = useRol();
  const ver = puedeVer(rolTesoreria, "operacion");
  const escribir = puedeEscribir(rolTesoreria, "operacion");

  const [integrantes, setIntegrantes] = useState<AdminIntegranteBD[]>([]);
  const [jugadores, setJugadores] = useState<Jugador[]>([]);
  const [cargando, setCargando] = useState(true);
  const [mensaje, setMensaje] = useState<Mensaje>(null);

  const [busqueda, setBusqueda] = useState("");
  const [filtroTipo, setFiltroTipo] = useState("");
  const [filtroEstado, setFiltroEstado] = useState("");

  const [editandoId, setEditandoId] = useState<number | null>(null);
  const [nombre, setNombre] = useState("");
  const [apellido, setApellido] = useState("");
  const [telefono, setTelefono] = useState("");
  const [correo, setCorreo] = useState("");
  const [tipo, setTipo] = useState<string>("Jugador");
  const [jugadorId, setJugadorId] = useState("");
  const [errores, setErrores] = useState<Errores>({});
  const [guardando, setGuardando] = useState(false);

  const cargar = useCallback(async () => {
    const id = liga.id;
    const [n, j] = await Promise.all([
      traerTodo<AdminIntegranteBD>((d, h) =>
        supabase
          .from("admin_integrantes")
          .select("*")
          .eq("liga_id", id)
          .order("nombre", { ascending: true })
          .order("apellido", { ascending: true })
          .order("id", { ascending: true })
          .range(d, h)
      ),
      traerTodo<Jugador>((d, h) =>
        supabase.from("jugadores").select("id, nombre").eq("liga_id", id).order("nombre").order("id").range(d, h)
      ),
    ]);
    if (n.error || j.error) {
      console.error("Error cargando los integrantes:", n.error ?? j.error);
      setMensaje({ tipo: "error", texto: "No se pudieron cargar todos los datos de los integrantes." });
    }
    setIntegrantes(n.data ?? []);
    setJugadores(j.data ?? []);
    setCargando(false);
  }, [liga.id]);

  useEffect(() => {
    if (!ver) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- carga inicial desde la API
    void cargar();
  }, [ver, cargar]);

  function limpiar() {
    setEditandoId(null);
    setNombre("");
    setApellido("");
    setTelefono("");
    setCorreo("");
    setTipo("Jugador");
    setJugadorId("");
    setErrores({});
  }

  function editar(i: AdminIntegranteBD) {
    setEditandoId(i.id);
    setNombre(i.nombre);
    setApellido(i.apellido || "");
    setTelefono(i.telefono || "");
    setCorreo(i.correo || "");
    setTipo(i.tipo);
    setJugadorId(i.jugador_id !== null ? String(i.jugador_id) : "");
    setErrores({});
    setMensaje(null);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  // Al vincular un jugador se usa el nombre administrativo si ya existe; si no, el del jugador.
  function elegirJugador(valor: string) {
    setJugadorId(valor);
    if (!valor) return;
    const existente = integrantes.find((i) => i.jugador_id === Number(valor) && i.id !== editandoId);
    if (existente) {
      setNombre(existente.nombre);
      setApellido(existente.apellido || "");
      return;
    }
    const jugador = jugadores.find((x) => x.id === Number(valor));
    if (!jugador) return;
    const partes = jugador.nombre.trim().split(/\s+/);
    setNombre(partes[0] || "");
    setApellido(partes.slice(1).join(" "));
  }

  async function guardar(ev: FormEvent) {
    ev.preventDefault();
    setMensaje(null);
    const nuevos: Errores = {};
    if (!nombre.trim()) nuevos.nombre = "El nombre es obligatorio.";
    if (!apellido.trim() && tipo !== "Jugador") nuevos.apellido = "El apellido es obligatorio para este tipo de integrante.";
    setErrores(nuevos);
    if (Object.keys(nuevos).length > 0) return;

    setGuardando(true);
    const datos = {
      nombre: nombre.trim(),
      apellido: apellido.trim(),
      telefono: telefono.trim() || null,
      correo: correo.trim() || null,
      tipo,
      jugador_id: jugadorId ? Number(jugadorId) : null,
    };
    const { error } = editandoId
      ? await supabase.from("admin_integrantes").update(datos).eq("id", editandoId).eq("liga_id", liga.id)
      : await supabase.from("admin_integrantes").insert({ ...datos, estado: "Activo", liga_id: liga.id });
    setGuardando(false);
    if (error) {
      console.error(error);
      setMensaje({ tipo: "error", texto: traducirErrorPlan(error) });
      return;
    }
    setMensaje({ tipo: "exito", texto: editandoId ? "Integrante actualizado." : "Integrante creado." });
    limpiar();
    await cargar();
  }

  async function cambiarEstado(i: AdminIntegranteBD) {
    setMensaje(null);
    const estado = i.estado === "Activo" ? "Inactivo" : "Activo";
    const { error } = await supabase.from("admin_integrantes").update({ estado }).eq("id", i.id).eq("liga_id", liga.id);
    if (error) {
      console.error(error);
      setMensaje({ tipo: "error", texto: traducirErrorPlan(error) });
      return;
    }
    setMensaje({ tipo: "exito", texto: `${nombreDe(i)} ahora está ${estado.toLowerCase()}.` });
    await cargar();
  }

  async function borrar(i: AdminIntegranteBD) {
    if (!window.confirm(`¿Eliminar a ${nombreDe(i)}? Esta acción no se puede deshacer.`)) return;
    setMensaje(null);
    const { error } = await supabase.from("admin_integrantes").delete().eq("id", i.id).eq("liga_id", liga.id);
    if (error) {
      console.error(error);
      setMensaje({ tipo: "error", texto: traducirErrorPlan(error) });
      return;
    }
    if (editandoId === i.id) limpiar();
    setMensaje({ tipo: "exito", texto: "Integrante eliminado." });
    await cargar();
  }

  const filtrados = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    return integrantes.filter((i) => {
      if (filtroTipo && i.tipo !== filtroTipo) return false;
      if (filtroEstado && i.estado !== filtroEstado) return false;
      if (!q) return true;
      return `${nombreDe(i)} ${i.telefono ?? ""} ${i.correo ?? ""}`.toLowerCase().includes(q);
    });
  }, [integrantes, busqueda, filtroTipo, filtroEstado]);

  const activos = integrantes.filter((i) => i.estado === "Activo").length;
  const inactivos = integrantes.filter((i) => i.estado === "Inactivo").length;

  // Nombre que se muestra en el selector: el administrativo si el jugador ya está vinculado.
  const nombreJugador = (j: Jugador) => {
    const i = integrantes.find((x) => x.jugador_id === j.id);
    return i ? nombreDe(i) : j.nombre;
  };

  if (!ver) {
    return (
      <div className="mx-auto max-w-4xl">
        <TituloPagina>Integrantes</TituloPagina>
        <NavTesoreria />
        <Aviso tipo="info">Tu rol no tiene acceso a la operación de la tesorería.</Aviso>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl">
      <TituloPagina subtitulo="Jugadores, entrenadores, directivos y demás integrantes de la liga">Integrantes</TituloPagina>
      <NavTesoreria />

      {mensaje && (
        <div className="mb-4">
          <Aviso tipo={mensaje.tipo} onCerrar={() => setMensaje(null)}>
            {mensaje.texto}
          </Aviso>
        </div>
      )}

      <div className="space-y-6">
        <div className="grid gap-3 sm:grid-cols-3">
          <TarjetaCifra titulo="Total integrantes" valor={cargando ? "…" : integrantes.length} />
          <TarjetaCifra titulo="Activos" valor={cargando ? "…" : activos} />
          <TarjetaCifra titulo="Inactivos" valor={cargando ? "…" : inactivos} />
        </div>

        {escribir && (
          <Tarjeta titulo={editandoId ? "Editar integrante" : "Nuevo integrante"}>
            <form onSubmit={guardar} noValidate className="grid gap-4 md:grid-cols-2">
              <Campo
                etiqueta="Nombre"
                value={nombre}
                onChange={(e) => setNombre(e.target.value)}
                readOnly={!!jugadorId}
                placeholder="Ej. Juan"
                error={errores.nombre}
              />
              <Campo
                etiqueta={tipo !== "Jugador" ? "Apellido" : "Apellido (opcional)"}
                value={apellido}
                onChange={(e) => setApellido(e.target.value)}
                readOnly={!!jugadorId}
                placeholder="Ej. Pérez"
                error={errores.apellido}
              />
              <Campo
                etiqueta="Teléfono (opcional)"
                type="tel"
                value={telefono}
                onChange={(e) => setTelefono(e.target.value)}
                placeholder="Ej. 809-555-5555"
              />
              <Campo
                etiqueta="Correo (opcional)"
                type="email"
                value={correo}
                onChange={(e) => setCorreo(e.target.value)}
                placeholder="correo@ejemplo.com"
              />
              <Campo etiqueta="Tipo" como="select" value={tipo} onChange={(e) => setTipo(e.target.value)}>
                {TIPOS_INTEGRANTE.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </Campo>
              <Campo
                etiqueta="Jugador de la liga (opcional)"
                como="select"
                value={jugadorId}
                onChange={(e) => elegirJugador(e.target.value)}
                ayuda={cargando ? "Cargando jugadores…" : `${jugadores.length} jugadores disponibles.`}
              >
                <option value="">{jugadores.length === 0 && !cargando ? "No hay jugadores disponibles" : "Sin vincular"}</option>
                {jugadores.map((j) => (
                  <option key={j.id} value={j.id}>
                    {nombreJugador(j)}
                  </option>
                ))}
              </Campo>
              <div className="flex flex-wrap gap-2 md:col-span-2">
                <Boton type="submit" cargando={guardando}>
                  {editandoId ? "Guardar cambios" : "Crear integrante"}
                </Boton>
                {editandoId && (
                  <Boton variante="secundario" onClick={limpiar}>
                    Cancelar edición
                  </Boton>
                )}
              </div>
            </form>
          </Tarjeta>
        )}

        <Tarjeta titulo="Lista de integrantes">
          <div className="mb-4 grid gap-3 sm:grid-cols-3">
            <Campo
              etiqueta="Buscar"
              type="search"
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              placeholder="Nombre, teléfono o correo"
            />
            <Campo etiqueta="Tipo" como="select" value={filtroTipo} onChange={(e) => setFiltroTipo(e.target.value)}>
              <option value="">Todos</option>
              {TIPOS_INTEGRANTE.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </Campo>
            <Campo etiqueta="Estado" como="select" value={filtroEstado} onChange={(e) => setFiltroEstado(e.target.value)}>
              <option value="">Todos</option>
              <option value="Activo">Activo</option>
              <option value="Inactivo">Inactivo</option>
            </Campo>
          </div>

          {cargando ? (
            <p className="text-tenue">Cargando los integrantes…</p>
          ) : filtrados.length === 0 ? (
            <p className="text-tenue">
              {integrantes.length === 0 ? "No hay integrantes registrados." : "No hay integrantes que coincidan con los filtros."}
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[800px] text-left text-sm">
                <thead>
                  <tr className="border-b border-linea text-tenue">
                    <th className="py-2 pr-3 font-bold">Integrante</th>
                    <th className="py-2 pr-3 font-bold">Contacto</th>
                    <th className="py-2 pr-3 font-bold">Tipo</th>
                    <th className="py-2 pr-3 font-bold">Estado</th>
                    {escribir && <th className="py-2 font-bold">Acciones</th>}
                  </tr>
                </thead>
                <tbody>
                  {filtrados.map((i) => (
                    <tr key={i.id} className="border-b border-linea last:border-0">
                      <td className="py-3 pr-3">
                        <p className="font-bold text-tinta">{nombreDe(i)}</p>
                        {i.jugador_id !== null && <p className="text-xs text-tenue">Jugador vinculado</p>}
                      </td>
                      <td className="py-3 pr-3 text-tinta">
                        <p>{i.telefono || "Sin teléfono"}</p>
                        <p className="text-tenue">{i.correo || "Sin correo"}</p>
                      </td>
                      <td className="py-3 pr-3 text-tinta">{i.tipo}</td>
                      <td className="py-3 pr-3 text-tinta">{i.estado}</td>
                      {escribir && (
                        <td className="py-3">
                          <div className="flex flex-wrap gap-2">
                            <Boton variante="secundario" onClick={() => editar(i)} aria-label={`Editar ${nombreDe(i)}`}>
                              Editar
                            </Boton>
                            <Boton variante="secundario" onClick={() => void cambiarEstado(i)}>
                              {i.estado === "Activo" ? "Desactivar" : "Activar"}
                            </Boton>
                            <Boton variante="peligro" onClick={() => void borrar(i)} aria-label={`Eliminar ${nombreDe(i)}`}>
                              <Trash2 size={16} aria-hidden="true" /> Eliminar
                            </Boton>
                          </div>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {!cargando && (
            <p className="mt-4 text-right text-sm font-bold text-tenue">
              Mostrando {filtrados.length} de {integrantes.length}
            </p>
          )}
        </Tarjeta>
      </div>
    </div>
  );
}
