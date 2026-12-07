"use client";

/* eslint-disable @next/next/no-img-element -- vistas previas de archivos locales */
import { useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { traducirErrorPlan } from "@/lib/planes";
import { useLiga } from "@/app/components/LigaContext";
import { Aviso, Boton, Campo, Tarjeta, TituloPagina } from "@/app/components/ui";
import { SoloLectura, useRol } from "@/app/components/admin/RolContext";
import { ACCEPT_IMAGEN, extensionDeTipo, validarImagen } from "@/lib/imagenes";
import type { ConfiguracionLiga } from "@/lib/liga";

const HEX = /^#[0-9a-fA-F]{6}$/;

type Formulario = {
  nombre: string;
  nombre_corto: string;
  descripcion: string;
  ciudad: string;
  color_primario: string;
  color_secundario: string;
  temporada: string;
  inicio_temporada: string;
  inauguracion_fecha: string;
  inauguracion_lugar: string;
  campeon_equipo: string;
  campeon_temporada: string;
  instagram: string;
  youtube: string;
};

// "2026-09-18T18:00:00-04:00" → "2026-09-18T18:00" (hora de RD) para el campo.
const aCampoFechaHora = (iso?: string) => (iso ? iso.slice(0, 16) : "");

export default function ConfiguracionLigaPage() {
  const router = useRouter();
  const { liga, equipos, logo, ruta } = useLiga();
  const { esAdministrador } = useRol();
  const c = liga.configuracion;

  const [f, setF] = useState<Formulario>({
    nombre: liga.nombre,
    nombre_corto: liga.nombre_corto ?? "",
    descripcion: liga.descripcion ?? "",
    ciudad: liga.ciudad ?? "",
    color_primario: liga.color_primario,
    color_secundario: liga.color_secundario,
    temporada: c.temporada ?? String(new Date().getFullYear()),
    inicio_temporada: c.inicio_temporada ?? "",
    inauguracion_fecha: aCampoFechaHora(c.inauguracion?.fecha),
    inauguracion_lugar: c.inauguracion?.lugar ?? "",
    campeon_equipo: c.campeon_defensor?.equipo ?? "",
    campeon_temporada: c.campeon_defensor?.temporada ?? "",
    instagram: c.redes?.instagram ?? "",
    youtube: c.redes?.youtube ?? "",
  });
  const [logoNuevo, setLogoNuevo] = useState<File | null>(null);
  const [bannerNuevo, setBannerNuevo] = useState<File | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [mensaje, setMensaje] = useState("");
  const [error, setError] = useState("");

  const cambiar = (campo: keyof Formulario) =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
      setF((actual) => ({ ...actual, [campo]: e.target.value }));

  async function subirImagen(archivo: File, tipo: "logo" | "banner") {
    const errorImagen = validarImagen(archivo);
    if (errorImagen) throw new Error(errorImagen);
    const extension = extensionDeTipo(archivo.type);
    const ruta = `${liga.id}/${tipo}-${Date.now()}.${extension}`;
    const { error: errorSubida } = await supabase.storage
      .from("Ligas")
      .upload(ruta, archivo, { contentType: archivo.type, upsert: false });
    if (errorSubida) throw new Error(`No se pudo subir el ${tipo}: ${errorSubida.message}. Si el problema continúa, revisa el almacenamiento de tu plan en Mi plan.`);
    return supabase.storage.from("Ligas").getPublicUrl(ruta).data.publicUrl;
  }

  function validar(): string | null {
    if (f.nombre.trim().length < 3) return "El nombre debe tener al menos 3 caracteres.";
    if (f.nombre_corto.trim().length > 30) return "El nombre corto admite hasta 30 caracteres.";
    if (!HEX.test(f.color_primario) || !HEX.test(f.color_secundario)) return "Los colores no son válidos.";
    for (const url of [f.instagram, f.youtube]) {
      if (url.trim() && !/^https:\/\/[^\s]+$/.test(url.trim())) {
        return "Los enlaces de redes deben empezar con https://";
      }
    }
    if (Boolean(f.campeon_equipo.trim()) !== Boolean(f.campeon_temporada.trim())) {
      return "Para el campeón defensor indica el equipo y la temporada.";
    }
    return null;
  }

  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    setMensaje("");
    setError("");
    const problema = validar();
    if (problema) return setError(problema);

    setGuardando(true);
    try {
      const logo_url = logoNuevo ? await subirImagen(logoNuevo, "logo") : liga.logo_url;
      const banner_url = bannerNuevo ? await subirImagen(bannerNuevo, "banner") : liga.banner_url;

      const configuracion: ConfiguracionLiga = {
        ...liga.configuracion,
        temporada: f.temporada.trim() || undefined,
        inicio_temporada: f.inicio_temporada || undefined,
        inauguracion: f.inauguracion_fecha
          ? { fecha: `${f.inauguracion_fecha}:00-04:00`, lugar: f.inauguracion_lugar.trim() || undefined }
          : undefined,
        campeon_defensor: f.campeon_equipo.trim()
          ? { equipo: f.campeon_equipo.trim(), temporada: f.campeon_temporada.trim() }
          : undefined,
        redes: {
          instagram: f.instagram.trim() || undefined,
          youtube: f.youtube.trim() || undefined,
        },
      };

      const { data: filas, error: errorGuardar } = await supabase
        .from("ligas")
        .update({
          nombre: f.nombre.trim(),
          nombre_corto: f.nombre_corto.trim() || null,
          descripcion: f.descripcion.trim() || null,
          ciudad: f.ciudad.trim() || null,
          color_primario: f.color_primario,
          color_secundario: f.color_secundario,
          logo_url,
          banner_url,
          configuracion: JSON.parse(JSON.stringify(configuracion)),
        })
        .eq("id", liga.id)
        .select("id");

      if (errorGuardar) throw new Error(errorGuardar.message);
      // Sin permiso, RLS no da error: simplemente no actualiza filas.
      if (!filas?.length) throw new Error("Solo los administradores de la liga pueden cambiar la configuración.");

      setLogoNuevo(null);
      setBannerNuevo(null);
      setMensaje("✅ Configuración guardada. Los cambios ya se ven en la página de la liga.");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? traducirErrorPlan(err) : "No se pudo guardar la configuración.");
    } finally {
      setGuardando(false);
    }
  }

  return (
    <div className="mx-auto max-w-3xl">
      <TituloPagina>⚙️ Configuración de la liga</TituloPagina>
      <p className="-mt-4 mb-6 text-base text-tenue">
        Así se presenta tu liga en{" "}
        <a href={ruta("/")} className="font-bold text-liga underline" target="_blank" rel="noreferrer">
          su página pública
        </a>
        .
      </p>

      <SoloLectura />

      <form onSubmit={guardar}>
        <fieldset disabled={!esAdministrador} className="min-w-0 space-y-6">
        <Tarjeta titulo="Identidad">
          <div className="grid gap-4 md:grid-cols-2">
            <Campo etiqueta="Nombre completo" value={f.nombre} onChange={cambiar("nombre")} maxLength={120} required />
            <Campo etiqueta="Nombre corto (siglas)" value={f.nombre_corto} onChange={cambiar("nombre_corto")} maxLength={30} />
            <Campo etiqueta="Ciudad" value={f.ciudad} onChange={cambiar("ciudad")} maxLength={80} />
            <div className="grid grid-cols-2 gap-3">
              <Campo etiqueta="Color principal" type="color" value={f.color_primario} onChange={cambiar("color_primario")} />
              <Campo etiqueta="Color secundario" type="color" value={f.color_secundario} onChange={cambiar("color_secundario")} />
            </div>
            <div className="md:col-span-2">
              <Campo etiqueta="Descripción" como="textarea" rows={3} value={f.descripcion} onChange={cambiar("descripcion")} maxLength={600} />
            </div>
          </div>
        </Tarjeta>

        <Tarjeta titulo="Logo y banner">
          <div className="grid gap-6 md:grid-cols-2">
            <div>
              <p className="text-sm font-bold text-tinta">Logo (cuadrado, PNG recomendado)</p>
              <img
                src={logoNuevo ? URL.createObjectURL(logoNuevo) : logo}
                alt="Logo de la liga"
                className="mt-2 h-28 w-28 rounded-xl bg-fondo object-contain p-2"
              />
              {esAdministrador && <div className="mt-2"><Campo etiqueta="Elegir logo" type="file" accept={ACCEPT_IMAGEN} onChange={(e) => setLogoNuevo(e.target.files?.[0] ?? null)} /></div>}
            </div>
            <div>
              <p className="text-sm font-bold text-tinta">Banner de portada (horizontal, 1536 × 1024 aprox.)</p>
              {bannerNuevo || liga.banner_url ? (
                <img
                  src={bannerNuevo ? URL.createObjectURL(bannerNuevo) : liga.banner_url ?? ""}
                  alt="Banner de la liga"
                  className="mt-2 h-28 w-full rounded-xl bg-fondo object-cover"
                />
              ) : (
                <p className="mt-2 rounded-xl bg-fondo p-4 text-sm text-tenue">
                  Sin banner: la portada usa tu logo y tus colores.
                </p>
              )}
              {esAdministrador && <div className="mt-2"><Campo etiqueta="Elegir banner" type="file" accept={ACCEPT_IMAGEN} onChange={(e) => setBannerNuevo(e.target.files?.[0] ?? null)} /></div>}
            </div>
          </div>
        </Tarjeta>

        <Tarjeta titulo="Temporada">
          <div className="grid gap-4 md:grid-cols-2">
            <Campo etiqueta="Temporada en curso" value={f.temporada} onChange={cambiar("temporada")} maxLength={20} placeholder="2026" />
            <Campo etiqueta="Inicio de la temporada" type="date" value={f.inicio_temporada} onChange={cambiar("inicio_temporada")} />
            <Campo etiqueta="Inauguración (opcional, muestra una cuenta regresiva)" type="datetime-local" value={f.inauguracion_fecha} onChange={cambiar("inauguracion_fecha")} />
            <Campo etiqueta="Lugar de la inauguración" value={f.inauguracion_lugar} onChange={cambiar("inauguracion_lugar")} maxLength={120} />
            <Campo etiqueta="Campeón defensor (opcional)" como="select" value={f.campeon_equipo} onChange={cambiar("campeon_equipo")}>
                <option value="">— Ninguno —</option>
                {equipos.map((e) => (
                  <option key={e.id} value={e.nombre}>{e.nombre}</option>
                ))}
                {f.campeon_equipo && !equipos.some((e) => e.nombre === f.campeon_equipo) && (
                  <option value={f.campeon_equipo}>{f.campeon_equipo}</option>
                )}
              </Campo>
            <Campo etiqueta="Temporada en que fue campeón" value={f.campeon_temporada} onChange={cambiar("campeon_temporada")} maxLength={20} placeholder="2025" />
          </div>
        </Tarjeta>

        <Tarjeta titulo="Redes sociales">
          <div className="grid gap-4 md:grid-cols-2">
            <Campo etiqueta="Instagram" value={f.instagram} onChange={cambiar("instagram")} placeholder="https://www.instagram.com/tu-liga" />
            <Campo etiqueta="YouTube" value={f.youtube} onChange={cambiar("youtube")} placeholder="https://www.youtube.com/@tu-liga" />
          </div>
        </Tarjeta>

        {error && <Aviso tipo="error">{error}</Aviso>}
        {mensaje && <Aviso tipo="exito">{mensaje}</Aviso>}

        {esAdministrador && (
        <Boton type="submit" tamano="lg" cargando={guardando} className="w-full">
          Guardar configuración
        </Boton>
        )}
        </fieldset>
      </form>
    </div>
  );
}
