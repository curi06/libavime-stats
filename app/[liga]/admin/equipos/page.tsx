"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { useLiga } from "@/app/components/LigaContext";
import { colorDeEquipo } from "@/lib/liga";

export default function AdminEquipos() {
  const { liga, equipos: equiposLiga, ruta, nombre: nombreLiga, temporada } = useLiga();
  const router = useRouter();
  const [nombre, setNombre] = useState("");
  const [slug, setSlug] = useState("");
  const [logo, setLogo] = useState("");
  const [subiendo, setSubiendo] = useState(false);
  const [colorPrincipal, setColorPrincipal] = useState("");
  const [colorSecundario, setColorSecundario] = useState("");

  const [equipos, setEquipos] = useState<any[]>([]);
  const [editandoId, setEditandoId] = useState<number | null>(null);

 useEffect(() => {
  verificarSesion();
  cargarEquipos();
}, []);

async function verificarSesion() {
  const {
    data: { session },
  } = await supabase.auth.getSession();

  if (!session) {
    router.push("/login");
  }
}

  async function cargarEquipos() {
    const { data, error } = await supabase
      .from("equipos")
      .select("*")
      .eq("liga_id", liga.id)
      .order("nombre");

    if (!error && data) {
      setEquipos(data);
    }
  }
async function subirLogo(
  e: React.ChangeEvent<HTMLInputElement>
) {
  const archivo = e.target.files?.[0];

  if (!archivo) return;

  setSubiendo(true);

  // Carpeta por liga: las políticas de Storage solo permiten subir
  // a la carpeta de la liga que uno administra.
  const nombreArchivo =
    `${liga.id}/${Date.now()}-${archivo.name.replace(/[^a-zA-Z0-9._-]/g, "-")}`;

  const { error } = await supabase.storage
    .from("Equipos")
    .upload(nombreArchivo, archivo);

  if (error) {
    alert(error.message);
    setSubiendo(false);
    return;
  }

  const { data } = supabase.storage
    .from("Equipos")
    .getPublicUrl(nombreArchivo);

  setLogo(data.publicUrl);

  setSubiendo(false);
}

  async function guardarEquipo(e: React.FormEvent) {
    e.preventDefault();

    if (editandoId) {
      const { error } = await supabase
        .from("equipos")
        .update({
          nombre,
          slug,
          logo,
          // "color" es el que usan las páginas; color_principal queda igual por compatibilidad.
          color: colorPrincipal || colorDeEquipo({ nombre }),
          color_principal: colorPrincipal || colorDeEquipo({ nombre }),
          color_secundario: colorSecundario,
        })
      .eq("liga_id", liga.id)
        .eq("id", editandoId);

      if (error) {
        alert(error.message);
        return;
      }

      alert("Equipo actualizado");

      setEditandoId(null);
      limpiarFormulario();
      cargarEquipos();
      router.refresh(); // actualiza la lista de equipos de la liga

      return;
    }

    const { error } = await supabase
      .from("equipos")
      .insert([
        {
          liga_id: liga.id,
          nombre,
          slug,
          logo,
          // "color" es el que usan las páginas; color_principal queda igual por compatibilidad.
          color: colorPrincipal || colorDeEquipo({ nombre }),
          color_principal: colorPrincipal || colorDeEquipo({ nombre }),
          color_secundario: colorSecundario,
        },
      ]);

    if (error) {
      alert(error.message);
      return;
    }

    alert("Equipo guardado");

    limpiarFormulario();
    cargarEquipos();
    router.refresh(); // actualiza la lista de equipos de la liga
  }

  function limpiarFormulario() {
    setNombre("");
    setSlug("");
    setLogo("");
    setColorPrincipal("");
    setColorSecundario("");
  }
async function eliminarEquipo(id: number) {
  const confirmar = confirm(
    "¿Deseas eliminar este equipo?"
  );

  if (!confirmar) return;

  const { error } = await supabase
    .from("equipos")
    .delete()
      .eq("liga_id", liga.id)
    .eq("id", id);

  if (error) {
    alert(error.message);
    return;
  }

  setEditandoId(null);

  alert("Formulario limpiado");

  limpiarFormulario();

  cargarEquipos();
  router.refresh(); // actualiza la lista de equipos de la liga
}

  function editarEquipo(equipo: any) {
    setEditandoId(equipo.id);

    setNombre(equipo.nombre || "");
    setSlug(equipo.slug || "");
    setLogo(equipo.logo || "");
    // Si antes se escribió un nombre ("Verde"), se traduce al color.
    setColorPrincipal(colorDeEquipo(equipo));
    setColorSecundario(
      /^#[0-9a-f]{6}$/i.test(equipo.color_secundario ?? "") ? equipo.color_secundario : "#ffffff"
    );
  }

  return (
    <main className="min-h-screen bg-slate-100 p-6 md:p-10">
<div className="flex justify-end mb-6">
  <button
    onClick={async () => {
      await supabase.auth.signOut();
      router.push("/login");
    }}
    className="bg-red-500 hover:bg-red-600 text-white font-bold px-5 py-3 rounded-xl"
  >
    🚪 Cerrar sesión
  </button>
</div>
      <div className="max-w-4xl mx-auto">

        <h1 className="text-4xl font-black text-blue-900 text-center mb-2">
          ⚙️ Panel Administrativo {nombreLiga}
        </h1>

        <h2 className="text-2xl font-bold text-center mb-8">
          🏀 Gestión de Equipos
        </h2>

        <div className="bg-white rounded-2xl shadow-lg p-8">

          <h3 className="text-2xl font-bold mb-6">
            {editandoId
              ? "✏️ Editando Equipo"
              : "➕ Nuevo Equipo"}
          </h3>

          <form
            onSubmit={guardarEquipo}
            className="grid grid-cols-[minmax(0,1fr)] gap-4"
          >

            <input
              type="text"
              placeholder="Nombre"
              value={nombre}
              onChange={(e) =>
                setNombre(e.target.value)
              }
              className="border rounded-xl p-3"
            />

            <input
              type="text"
              placeholder="Slug"
              value={slug}
              onChange={(e) =>
                setSlug(e.target.value)
              }
              className="border rounded-xl p-3"
            />

            <input

  type="file"
  accept="image/*"
  onChange={subirLogo}
  className="w-full min-w-0 text-sm text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-blue-900 file:px-3 file:py-2 file:font-bold file:text-white rounded-xl border p-3"
/>

{subiendo && (
  <p className="text-blue-700 font-semibold">
    Subiendo logo...
  </p>
)}

{logo && (
  <img
    src={logo}
    alt="Logo del equipo"
    className="w-24 h-24 object-contain mx-auto"
  />
)}

            
            <div className="grid grid-cols-2 gap-3">
              <label className="flex items-center gap-3 rounded-xl border p-2 text-sm font-bold text-slate-700">
                <input
                  type="color"
                  value={colorPrincipal || colorDeEquipo({ nombre: nombre || "Equipo" })}
                  onChange={(e) => setColorPrincipal(e.target.value)}
                  className="h-10 w-12 shrink-0 cursor-pointer rounded-lg"
                  aria-label="Color principal del equipo"
                />
                Color principal
              </label>
              <label className="flex items-center gap-3 rounded-xl border p-2 text-sm font-bold text-slate-700">
                <input
                  type="color"
                  value={colorSecundario || "#ffffff"}
                  onChange={(e) => setColorSecundario(e.target.value)}
                  className="h-10 w-12 shrink-0 cursor-pointer rounded-lg"
                  aria-label="Color secundario del equipo"
                />
                Color secundario
              </label>
            </div>

            <button
              type="submit"
              className="
                bg-blue-900
                text-white
                p-4
                rounded-xl
                font-bold
              "
            >
              {editandoId
                ? "✏️ Actualizar Equipo"
                : "💾 Guardar Equipo"}
            </button>

          </form>

          <hr className="my-8" />

          <h3 className="text-2xl font-bold mb-4">
            Equipos Registrados
          </h3>

          <div className="space-y-3">

            {equipos.map((equipo) => (
              <div
                key={equipo.id}
                className="
                  border
                  rounded-xl
                  p-4
                  bg-slate-50
                "
              >
                <p className="font-bold text-lg">
                  {equipo.nombre}
                </p>

                <p>
                  Slug: {equipo.slug}
                </p>

                <div className="flex flex-col md:flex-row gap-2 mt-3">

                  <button
                    type="button"
                    onClick={() =>
                      editarEquipo(equipo)
                    }
                    className="
                      bg-amber-500
                      text-white
                      px-4
                      py-2
                      rounded-lg
                      font-bold
                    "
                  >
                    ✏️ Editar
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      eliminarEquipo(
                        equipo.id
                      )
                    }
                    className="
                      bg-red-600
                      text-white
                      px-4
                      py-2
                      rounded-lg
                      font-bold
                    "
                  >
                    🗑️ Eliminar
                  </button>

                </div>

              </div>
            ))}

          </div>

        </div>

      </div>

    </main>
  );
}
