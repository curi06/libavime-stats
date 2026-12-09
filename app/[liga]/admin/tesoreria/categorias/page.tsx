"use client";

import { Pencil, Power, X } from "lucide-react";
import { type FormEvent, useCallback, useEffect, useState } from "react";
import { useLiga } from "@/app/components/LigaContext";
import { useRol } from "@/app/components/admin/RolContext";
import NavTesoreria from "@/app/components/tesoreria/NavTesoreria";
import { Aviso, Boton, Campo, Tarjeta, TituloPagina } from "@/app/components/ui";
import { traducirErrorPlan } from "@/lib/planes";
import { supabase } from "@/lib/supabase";
import { puedeEscribir, puedeVer } from "@/lib/tesoreria";
import type { AdminCategoriaBD } from "@/lib/tipos-db";

type Mensaje = { tipo: "exito" | "error"; texto: string } | null;

export default function CategoriasPage() {
  const { liga } = useLiga();
  const { rolTesoreria } = useRol();
  const ver = puedeVer(rolTesoreria, "finanzas");
  const escribir = puedeEscribir(rolTesoreria, "finanzas");

  const [categorias, setCategorias] = useState<AdminCategoriaBD[]>([]);
  const [cargando, setCargando] = useState(true);
  const [mensaje, setMensaje] = useState<Mensaje>(null);

  const [editandoId, setEditandoId] = useState<number | null>(null);
  const [nombre, setNombre] = useState("");
  const [tipo, setTipo] = useState<"Ingreso" | "Egreso">("Ingreso");
  const [errorNombre, setErrorNombre] = useState("");
  const [guardando, setGuardando] = useState(false);

  const cargar = useCallback(async () => {
    const { data, error } = await supabase
      .from("admin_categorias")
      .select("*")
      .eq("liga_id", liga.id)
      .order("nombre")
      .order("id");
    if (error) {
      console.error("Error cargando las categorías:", error);
      setMensaje({ tipo: "error", texto: "No se pudieron cargar las categorías." });
    }
    setCategorias((data as AdminCategoriaBD[] | null) ?? []);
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
    setTipo("Ingreso");
    setErrorNombre("");
  }

  function editar(c: AdminCategoriaBD) {
    setEditandoId(c.id);
    setNombre(c.nombre);
    setTipo(c.tipo);
    setErrorNombre("");
    setMensaje(null);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function guardar(ev: FormEvent) {
    ev.preventDefault();
    setMensaje(null);
    if (!nombre.trim()) {
      setErrorNombre("Escribe el nombre de la categoría.");
      return;
    }
    setErrorNombre("");
    setGuardando(true);
    // Al editar solo se cambia el nombre: el tipo no se toca porque ya hay movimientos con él.
    const { error } = editandoId
      ? await supabase.from("admin_categorias").update({ nombre: nombre.trim() }).eq("id", editandoId).eq("liga_id", liga.id)
      : await supabase.from("admin_categorias").insert({ nombre: nombre.trim(), tipo, activa: true, liga_id: liga.id });
    setGuardando(false);
    if (error) {
      console.error(error);
      setMensaje({ tipo: "error", texto: traducirErrorPlan(error) });
      return;
    }
    setMensaje({ tipo: "exito", texto: editandoId ? "Categoría actualizada." : "Categoría creada." });
    limpiar();
    await cargar();
  }

  async function cambiarEstado(c: AdminCategoriaBD) {
    setMensaje(null);
    const { error } = await supabase
      .from("admin_categorias")
      .update({ activa: !c.activa })
      .eq("id", c.id)
      .eq("liga_id", liga.id);
    if (error) {
      console.error(error);
      setMensaje({ tipo: "error", texto: traducirErrorPlan(error) });
      return;
    }
    setMensaje({ tipo: "exito", texto: c.activa ? "Categoría desactivada. El historial se conserva." : "Categoría activada." });
    await cargar();
  }

  if (!ver) {
    return (
      <div className="mx-auto max-w-4xl">
        <TituloPagina>Categorías</TituloPagina>
        <NavTesoreria />
        <Aviso tipo="info">Tu rol no tiene acceso a las finanzas de la tesorería.</Aviso>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl">
      <TituloPagina subtitulo="Para clasificar los ingresos y los egresos">Categorías</TituloPagina>
      <NavTesoreria />

      {mensaje && (
        <div className="mb-4">
          <Aviso tipo={mensaje.tipo} onCerrar={() => setMensaje(null)}>
            {mensaje.texto}
          </Aviso>
        </div>
      )}

      <div className="space-y-6">
        {escribir && (
          <Tarjeta titulo={editandoId ? "Editar categoría" : "Nueva categoría"}>
            <form onSubmit={guardar} noValidate className="grid gap-4 md:grid-cols-2">
              <Campo
                etiqueta="Nombre de la categoría"
                value={nombre}
                onChange={(e) => setNombre(e.target.value)}
                placeholder="Ej. Inscripciones"
                error={errorNombre}
              />
              <Campo
                etiqueta="Tipo"
                como="select"
                value={tipo}
                disabled={editandoId !== null}
                onChange={(e) => setTipo(e.target.value as "Ingreso" | "Egreso")}
              >
                <option value="Ingreso">Ingreso</option>
                <option value="Egreso">Egreso</option>
              </Campo>
              <div className="flex flex-wrap gap-2 md:col-span-2">
                <Boton type="submit" cargando={guardando}>
                  {editandoId ? "Guardar cambios" : "Crear categoría"}
                </Boton>
                {editandoId && (
                  <Boton variante="secundario" onClick={limpiar}>
                    <X size={16} aria-hidden="true" /> Cancelar
                  </Boton>
                )}
              </div>
            </form>
          </Tarjeta>
        )}

        {cargando ? (
          <p className="text-tenue">Cargando las categorías…</p>
        ) : (
          (["Ingreso", "Egreso"] as const).map((t) => {
            const lista = categorias.filter((c) => c.tipo === t);
            return (
              <Tarjeta key={t} titulo={t === "Ingreso" ? "Categorías de ingresos" : "Categorías de egresos"}>
                {lista.length === 0 ? (
                  <p className="text-tenue">Todavía no hay categorías de {t === "Ingreso" ? "ingresos" : "egresos"}.</p>
                ) : (
                  <ul className="divide-y divide-linea">
                    {lista.map((c) => (
                      <li key={c.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                        <div>
                          <p className="font-bold text-tinta">{c.nombre}</p>
                          <p className="text-sm text-tenue">{c.activa ? "Activa" : "Inactiva"}</p>
                        </div>
                        {escribir && (
                          <div className="flex gap-2">
                            <Boton variante="secundario" onClick={() => editar(c)} aria-label={`Editar ${c.nombre}`}>
                              <Pencil size={16} aria-hidden="true" /> Editar
                            </Boton>
                            <Boton variante="secundario" onClick={() => void cambiarEstado(c)}>
                              <Power size={16} aria-hidden="true" /> {c.activa ? "Desactivar" : "Activar"}
                            </Boton>
                          </div>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </Tarjeta>
            );
          })
        )}
      </div>
    </div>
  );
}
