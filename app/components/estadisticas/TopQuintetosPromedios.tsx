"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { guardarArchivo } from "@/lib/guardar-archivo";
import { supabase } from "@/lib/supabase";
import { useLiga } from "@/app/components/LigaContext";
import { Download, Trophy } from "lucide-react";
import { CartelQuinteto, MEDIDAS_CARTEL, type FormatoCartel, PortadaAwards, VistaEscalada, type EquipoPortada } from "./CartelQuinteto";

/** Índice de la portada en las plantillas a descargar (los quintetos son 0, 1 y 2). */
const PORTADA = 3;

type JugadorTop = {
  id: number;
  nombre: string | null;
  equipo: string | null;
  foto: string | null;
  partidosJugados: number;
  ppg: number;
  rpg: number;
  apg: number;
  /** Posición registrada en el panel (opcional). */
  posicion?: string | number | null;
};

type Props = {
  jugadores: JugadorTop[];
  partidosPorEquipo: Record<string, number>;
  nombreLiga: string;
  temporada: string;
  fase: string;
  /** Logo de la liga (para el cartel). */
  logo: string;
  /** Equipos activos de la liga (para la portada). */
  equipos: EquipoPortada[];
};

type Rol = "base" | "escolta" | "alero" | "alaPivot" | "pivot";

type JugadorRanking = JugadorTop & { valoracion: number; juegosEquipo: number; rol: Rol };

/**
 * Puestos del quinteto. Sin posición registrada, el puesto se deduce de las
 * estadísticas: el base es quien más asiste, el pívot quien más rebotea, el
 * escolta el mejor anotador, el ala-pívot combina rebotes y puntos, y el alero
 * es el más completo. Se eligen primero los puestos más escasos (pívot, base).
 */
const ROLES: { rol: Rol; nombre: string; corto: string; puntaje: (j: JugadorRanking) => number }[] = [
  { rol: "pivot", nombre: "Pívot", corto: "P", puntaje: (j) => j.rpg * 3 + j.ppg * 0.5 },
  { rol: "base", nombre: "Base", corto: "B", puntaje: (j) => j.apg * 3 + j.ppg * 0.5 },
  { rol: "escolta", nombre: "Escolta", corto: "E", puntaje: (j) => j.ppg * 2 + j.apg * 0.5 },
  { rol: "alaPivot", nombre: "Ala-pívot", corto: "AP", puntaje: (j) => j.rpg * 1.5 + j.ppg },
  { rol: "alero", nombre: "Alero", corto: "A", puntaje: (j) => j.valoracion },
];
/** Orden de presentación en la tarjeta, como en una alineación. */
const ORDEN_ROLES: Rol[] = ["base", "escolta", "alero", "alaPivot", "pivot"];
const datosRol = (rol: Rol) => ROLES.find((r) => r.rol === rol)!;

/** Posición registrada en el panel (si la hay) → puesto del quinteto. */
function rolRegistrado(posicion: unknown): Rol | null {
  const p = String(posicion ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .trim()
    .toLowerCase();
  if (!p) return null;
  if (/^(base|armador|point|pg|1)$/.test(p)) return "base";
  if (/^(escolta|shooting|sg|2)$/.test(p)) return "escolta";
  if (/^(alero|small|sf|3)$/.test(p)) return "alero";
  if (/^(ala.?pivot|power|pf|4)$/.test(p)) return "alaPivot";
  if (/^(pivot|centro|center|c|5)$/.test(p)) return "pivot";
  return null;
}

/** Participación mínima: el jugador debe haber jugado el 60% de los partidos de su equipo. */
const PARTICIPACION_MINIMA = 0.6;

/** Oro, plata y bronce: 1.er, 2.º y 3.er quinteto. */
const QUINTETOS = [
  { titulo: "1.er Quinteto", equipo: "FIRST", acento: "#fbbf24", suave: "rgba(251,191,36,0.16)" },
  { titulo: "2.º Quinteto", equipo: "SECOND", acento: "#cbd5e1", suave: "rgba(203,213,225,0.14)" },
  { titulo: "3.er Quinteto", equipo: "THIRD", acento: "#e0915a", suave: "rgba(205,127,50,0.18)" },
] as const;

const normalizarEquipo = (valor: string | null) =>
  String(valor ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .trim()
    .toLowerCase();

const nombreArchivo = (valor: string) =>
  valor
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-zA-Z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .toLowerCase();

const iniciales = (nombre: string) =>
  nombre
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((parte) => parte.charAt(0))
    .join("")
    .toUpperCase();

const fotoValida = (foto: string | null) =>
  foto && (foto.startsWith("http") || foto.startsWith("/")) ? foto : null;

/** Foto redonda del jugador (o sus iniciales). Se usa <img> para que la exportación a PNG la incluya. */
function Foto({ jugador, tamano, borde }: { jugador: JugadorRanking; tamano: number; borde: string }) {
  const foto = fotoValida(jugador.foto);
  return (
    <div
      className="flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-white/10 font-black text-white/80"
      style={{ width: tamano, height: tamano, border: `3px solid ${borde}`, fontSize: tamano * 0.32 }}
    >
      {foto ? (
        // eslint-disable-next-line @next/next/no-img-element -- la exportación con html-to-image necesita <img> directo
        <img src={foto} alt="" crossOrigin="anonymous" className="h-full w-full object-cover" />
      ) : (
        <span aria-hidden="true">{iniciales(jugador.nombre ?? "")}</span>
      )}
    </div>
  );
}

/** Cifra que se resalta cuando es la que le dio el puesto al jugador. */
function Cifra({ activa, acento, children }: { activa: boolean; acento: string; children: React.ReactNode }) {
  return activa ? <strong style={{ color: acento }}>{children}</strong> : <>{children}</>;
}

/**
 * Prepara un logo para la placa clara de patrocinadores: quita su fondo liso
 * (negro o blanco, medido en las esquinas) y recorta los márgenes vacíos.
 * - Fondo blanco: el logo conserva sus colores originales.
 * - Fondo negro (logo claro): pasa a su versión oscura para leerse sobre la placa.
 * Si el fondo ya es transparente o no es liso, el logo se deja como viene.
 */
function limpiarFondo(lienzo: HTMLCanvasElement, ctx: CanvasRenderingContext2D): string {
  const { width: W, height: H } = lienzo;
  const imagen = ctx.getImageData(0, 0, W, H);
  const d = imagen.data;
  const esquinas = [0, W - 1, (H - 1) * W, H * W - 1].map((i) => i * 4);
  const transparente = esquinas.every((i) => d[i + 3] < 20);
  const luz = esquinas.map((i) => (d[i] + d[i + 1] + d[i + 2]) / 3);
  const oscuro = !transparente && luz.every((l) => l < 40);
  const claro = !transparente && luz.every((l) => l > 215);
  if (oscuro || claro) {
    for (let i = 0; i < d.length; i += 4) {
      const [r, g, b] = [d[i], d[i + 1], d[i + 2]];
      if (oscuro) {
        // Logo claro sobre negro: la opacidad sale del brillo; lo blanco/gris pasa a casi negro y los colores se quedan.
        const a = Math.max(r, g, b);
        d[i + 3] = a;
        if (a > 0) {
          const [cr, cg, cb] = [r, g, b].map((v) => Math.min(255, Math.round((v * 255) / a)));
          const gris = Math.max(cr, cg, cb) - Math.min(cr, cg, cb) < 40;
          [d[i], d[i + 1], d[i + 2]] = gris ? [17, 17, 17] : [cr, cg, cb];
        }
      } else {
        // Logo sobre blanco: la opacidad sale de lo oscuro y se recupera su color original.
        const a = 255 - Math.min(r, g, b);
        d[i + 3] = a;
        if (a > 0) [d[i], d[i + 1], d[i + 2]] = [r, g, b].map((v) => Math.max(0, Math.round(((v - (255 - a)) * 255) / a)));
      }
    }
  }
  // Recorte de márgenes vacíos.
  let x0 = W, y0 = H, x1 = -1, y1 = -1;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++)
      if (d[(y * W + x) * 4 + 3] > 24) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
  if (x1 < 0) return lienzo.toDataURL("image/png");
  ctx.putImageData(imagen, 0, 0);
  const recorte = document.createElement("canvas");
  recorte.width = x1 - x0 + 1;
  recorte.height = y1 - y0 + 1;
  recorte.getContext("2d")?.drawImage(lienzo, x0, y0, recorte.width, recorte.height, 0, 0, recorte.width, recorte.height);
  return recorte.toDataURL("image/png");
}

/** Ruta nueva en el bucket "Ligas" para el logo de un patrocinador. */
const rutaLogoPatrocinador = (ligaId: string) => `${ligaId}/patrocinador-${Date.now()}.png`;

/** ¿Safari (incluido cualquier navegador del iPhone, que usa WebKit)? */
const esSafari = () =>
  typeof navigator !== "undefined" &&
  (/iPad|iPhone|iPod/.test(navigator.userAgent) || /^((?!chrome|android|crios|fxios|edg).)*safari/i.test(navigator.userAgent));

/** Carga una imagen como blob (sin depender de CORS al dibujar) y la decodifica. */
async function cargarImagen(fuente: string): Promise<HTMLImageElement> {
  const respuesta = await fetch(fuente, { cache: "force-cache" });
  if (!respuesta.ok) throw new Error(String(respuesta.status));
  const url = URL.createObjectURL(await respuesta.blob());
  const imagen = new Image();
  imagen.src = url;
  try {
    await imagen.decode();
  } finally {
    // La imagen ya decodificada sigue siendo dibujable tras liberar la URL.
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }
  return imagen;
}

/** Recorta el lienzo a la caja (con esquinas redondas o círculo) de un elemento con overflow oculto. */
function recortarA(ctx: CanvasRenderingContext2D, el: HTMLElement, origen: DOMRect, escala: number) {
  const r = el.getBoundingClientRect();
  const cs = getComputedStyle(el);
  const bl = parseFloat(cs.borderLeftWidth) || 0;
  const bt = parseFloat(cs.borderTopWidth) || 0;
  const br = parseFloat(cs.borderRightWidth) || 0;
  const bb = parseFloat(cs.borderBottomWidth) || 0;
  // Caja interior (sin el borde), en px del cartel.
  const x = (r.left - origen.left) / escala + bl;
  const y = (r.top - origen.top) / escala + bt;
  const w = r.width / escala - bl - br;
  const h = r.height / escala - bt - bb;
  const radio = cs.borderTopLeftRadius;
  ctx.beginPath();
  if (radio.includes("%") ? parseFloat(radio) >= 50 : parseFloat(radio) >= Math.min(w, h) / 2) {
    ctx.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
  } else {
    ctx.rect(x, y, w, h);
  }
  ctx.clip();
}

/**
 * Convierte el cartel en PNG sin que el navegador tenga que meter imágenes
 * dentro del SVG (Safari y todo navegador del iPhone las dejan en blanco):
 *  1) se captura el cartel SIN imágenes ni lo que va encima de las fotos;
 *  2) las imágenes se dibujan directamente en el lienzo, en su sitio exacto
 *     (con su recorte de franja o de círculo y su ajuste contain/cover);
 *  3) se captura aparte lo que va encima de las fotos (fundido y nombres) y
 *     se pone encima.
 */
async function capturarCartel(nodo: HTMLElement, ancho: number, alto: number): Promise<string> {
  const { toCanvas } = await import("html-to-image");
  const opciones = { pixelRatio: 1, width: ancho, height: alto };
  const imagenes = Array.from(nodo.querySelectorAll("img"));
  const encima = Array.from(nodo.querySelectorAll<HTMLElement>("[data-sobre-foto]"));

  // Posiciones de cada imagen (la vista en pantalla está reducida: se corrige con la escala).
  const origen = nodo.getBoundingClientRect();
  const escala = origen.width / ancho || 1;
  const cargadas = await Promise.all(
    imagenes.map(async (img) => {
      try {
        return await cargarImagen(img.currentSrc || img.src);
      } catch {
        return null;
      }
    })
  );

  const ocultar = (els: HTMLElement[]) => els.map((el) => [el, el.style.visibility] as const);
  const restaurar = (guardado: ReturnType<typeof ocultar>) => guardado.forEach(([el, v]) => (el.style.visibility = v));

  // 1) Fondo: sin imágenes ni capas de encima.
  const guardado1 = ocultar([...imagenes, ...encima]);
  imagenes.forEach((el) => (el.style.visibility = "hidden"));
  encima.forEach((el) => (el.style.visibility = "hidden"));
  let lienzo: HTMLCanvasElement;
  try {
    if (esSafari()) await toCanvas(nodo, opciones); // calienta las fuentes en Safari
    lienzo = await toCanvas(nodo, opciones);
  } finally {
    restaurar(guardado1);
  }
  const ctx = lienzo.getContext("2d");
  if (!ctx) throw new Error("Sin lienzo");

  // 2) Imágenes.
  imagenes.forEach((img, i) => {
    const fuente = cargadas[i];
    if (!fuente || !fuente.naturalWidth) return;
    const r = img.getBoundingClientRect();
    const x = (r.left - origen.left) / escala;
    const y = (r.top - origen.top) / escala;
    const w = r.width / escala;
    const h = r.height / escala;
    ctx.save();
    for (let el = img.parentElement; el && el !== nodo.parentElement; el = el.parentElement) {
      const cs = getComputedStyle(el);
      if (cs.overflow !== "visible" || cs.overflowX !== "visible") recortarA(ctx, el, origen, escala);
      if (el === nodo) break;
    }
    const ajuste = getComputedStyle(img).objectFit;
    const nw = fuente.naturalWidth;
    const nh = fuente.naturalHeight;
    if (ajuste === "contain" || ajuste === "cover") {
      const s = ajuste === "contain" ? Math.min(w / nw, h / nh) : Math.max(w / nw, h / nh);
      const dw = nw * s;
      const dh = nh * s;
      ctx.beginPath();
      ctx.rect(x, y, w, h);
      ctx.clip();
      ctx.drawImage(fuente, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
    } else {
      ctx.drawImage(fuente, x, y, w, h);
    }
    ctx.restore();
  });

  // 3) Lo que va encima de las fotos (fundido, puesto y nombre).
  if (encima.length) {
    const guardado2 = ocultar([nodo, ...encima]);
    nodo.style.visibility = "hidden";
    encima.forEach((el) => (el.style.visibility = "visible"));
    try {
      const capa = await toCanvas(nodo, opciones);
      ctx.drawImage(capa, 0, 0);
    } finally {
      restaurar(guardado2);
    }
  }
  return lienzo.toDataURL("image/png");
}

export default function TopQuintetosPromedios({ jugadores, partidosPorEquipo, nombreLiga, temporada, fase, logo, equipos }: Props) {
  // Logos de los patrocinadores (hasta 3): se guardan en la liga
  // (ligas.configuracion.patrocinadores + bucket "Ligas"), así salen en
  // cualquier navegador, en el teléfono y en la app. Solo el
  // Administrador de la liga los cambia.
  const { liga } = useLiga();
  const [patrocinadores, setPatrocinadores] = useState<string[]>(() =>
    (liga.configuracion.patrocinadores ?? []).filter((x) => typeof x === "string").slice(0, 3)
  );
  const [esAdministrador, setEsAdministrador] = useState(false);
  const [guardandoLogo, setGuardandoLogo] = useState(false);
  useEffect(() => {
    let activo = true;
    fetch(`/api/ligas/soy-admin?liga=${encodeURIComponent(liga.slug)}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((json) => activo && setEsAdministrador(json?.esAdministrador === true))
      .catch(() => undefined);
    return () => {
      activo = false;
    };
  }, [liga.slug]);

  /** Guarda la lista en la configuración de la liga (leyendo la actual para no pisar otros cambios). */
  async function guardarPatrocinadores(lista: string[]) {
    const { data: actual, error: errorLeer } = await supabase.from("ligas").select("configuracion").eq("id", liga.id).single();
    if (errorLeer) throw new Error(errorLeer.message);
    const configuracion = { ...((actual?.configuracion as object) ?? {}), patrocinadores: lista };
    const { data: filas, error: errorGuardar } = await supabase
      .from("ligas")
      .update({ configuracion })
      .eq("id", liga.id)
      .select("id");
    if (errorGuardar) throw new Error(errorGuardar.message);
    // Sin permiso, RLS no da error: simplemente no actualiza filas.
    if (!filas?.length) throw new Error("No tienes permiso para cambiar los patrocinadores de esta liga.");
    setPatrocinadores(lista);
  }

  async function cargarPatrocinador(archivo: File) {
    setError("");
    setGuardandoLogo(true);
    // Se reduce a 1000 px de ancho como máximo, se limpia el fondo y se sube como PNG.
    const url = URL.createObjectURL(archivo);
    try {
      const imagen = new Image();
      imagen.src = url;
      await imagen.decode();
      const escala = Math.min(1, 1000 / imagen.naturalWidth);
      const lienzo = document.createElement("canvas");
      lienzo.width = Math.round(imagen.naturalWidth * escala) || 1000;
      lienzo.height = Math.round(imagen.naturalHeight * escala) || 250;
      const ctx = lienzo.getContext("2d", { willReadFrequently: true });
      ctx?.drawImage(imagen, 0, 0, lienzo.width, lienzo.height);
      const datos = ctx ? limpiarFondo(lienzo, ctx) : lienzo.toDataURL("image/png");
      const png = await (await fetch(datos)).blob();
      const ruta = rutaLogoPatrocinador(liga.id);
      const { error: errorSubida } = await supabase.storage.from("Ligas").upload(ruta, png, { contentType: "image/png", upsert: false });
      if (errorSubida) throw new Error(`No se pudo subir el logo: ${errorSubida.message}`);
      const publica = supabase.storage.from("Ligas").getPublicUrl(ruta).data.publicUrl;
      await guardarPatrocinadores([...patrocinadores, publica].slice(0, 3));
    } catch (fallo) {
      setError(fallo instanceof Error && fallo.message ? fallo.message : "No se pudo leer el logo del patrocinador. Prueba con un PNG o JPG.");
    } finally {
      URL.revokeObjectURL(url);
      setGuardandoLogo(false);
    }
  }

  async function quitarPatrocinador(indice: number) {
    setError("");
    setGuardandoLogo(true);
    const quitado = patrocinadores[indice];
    try {
      await guardarPatrocinadores(patrocinadores.filter((_, i) => i !== indice));
      // Se borra el archivo si es de esta liga (no ocupa espacio del plan).
      const marca = "/object/public/Ligas/";
      const ruta = quitado?.includes(marca) ? decodeURIComponent(quitado.split(marca)[1]) : null;
      if (ruta?.startsWith(`${liga.id}/patrocinador-`)) await supabase.storage.from("Ligas").remove([ruta]);
    } catch (fallo) {
      setError(fallo instanceof Error ? fallo.message : "No se pudo quitar el logo.");
    } finally {
      setGuardandoLogo(false);
    }
  }


  const plantillasRef = useRef<Array<HTMLDivElement | null>>([]);
  const [descargando, setDescargando] = useState<number | null>(null);
  const [formato, setFormato] = useState<FormatoCartel>("horizontal");
  const medidas = MEDIDAS_CARTEL[formato];
  const textoMedidas = `${medidas.ancho} × ${medidas.alto}`;
  const sufijo = formato === "vertical" ? "-vertical" : "";
  const [error, setError] = useState("");

  const { quintetos, elegibles } = useMemo(() => {
    const pool: JugadorRanking[] = jugadores
      .map((jugador) => ({
        ...jugador,
        juegosEquipo: partidosPorEquipo[normalizarEquipo(jugador.equipo)] ?? 0,
        // Valoración por partido: puntos + rebotes + asistencias (PRA).
        valoracion: Number((jugador.ppg + jugador.rpg + jugador.apg).toFixed(1)),
        rol: "alero" as Rol,
      }))
      .filter(
        (jugador) =>
          jugador.nombre?.trim() &&
          jugador.juegosEquipo > 0 &&
          jugador.partidosJugados / jugador.juegosEquipo >= PARTICIPACION_MINIMA &&
          jugador.valoracion > 0
      );
    const total = pool.length;

    // Se arma el 1.er quinteto con el mejor de cada puesto; el 2.º y el 3.º con los que quedan.
    const armados: JugadorRanking[][] = [];
    for (let q = 0; q < 3 && pool.length > 0; q++) {
      const quinteto: JugadorRanking[] = [];
      for (const { rol, puntaje } of ROLES) {
        if (pool.length === 0) break;
        // Si hay jugadores con esa posición registrada, compiten solo ellos; si no, todos.
        const conPosicion = pool.filter((j) => rolRegistrado(j.posicion) === rol);
        const sinPosicion = pool.filter((j) => rolRegistrado(j.posicion) === null);
        const lista = conPosicion.length > 0 ? conPosicion : sinPosicion.length > 0 ? sinPosicion : pool;
        const elegido = [...lista].sort(
          (a, b) => puntaje(b) - puntaje(a) || b.valoracion - a.valoracion || String(a.nombre).localeCompare(String(b.nombre), "es")
        )[0];
        pool.splice(pool.indexOf(elegido), 1);
        quinteto.push({ ...elegido, rol });
      }
      quinteto.sort((a, b) => ORDEN_ROLES.indexOf(a.rol) - ORDEN_ROLES.indexOf(b.rol));
      armados.push(quinteto);
    }
    return { quintetos: armados, elegibles: total };
  }, [jugadores, partidosPorEquipo]);

  const ranking = quintetos.flat();

  async function descargarQuinteto(indice: number) {
    const plantilla = plantillasRef.current[indice];
    const esPortada = indice === PORTADA;
    if (!plantilla || (!esPortada && !quintetos[indice]?.length)) return;
    setDescargando(indice);
    setError("");
    try {
      await document.fonts.ready;
      // Las imágenes se dibujan aparte: así salen también en el iPhone.
      const png = await capturarCartel(plantilla, medidas.ancho, medidas.alto);
      await guardarArchivo(
        png,
        esPortada
          ? `${nombreArchivo(nombreLiga) || "liga"}-performance-awards-${temporada}${sufijo}.png`
          : `all-${nombreArchivo(nombreLiga) || "liga"}-${QUINTETOS[indice].equipo.toLowerCase()}-team-${temporada}${sufijo}.png`,
        "image/png"
      );
    } catch (errorDescarga) {
      console.error("Error generando imagen del quinteto:", errorDescarga);
      setError("No se pudo generar la imagen. Inténtalo de nuevo.");
    } finally {
      setDescargando(null);
    }
  }

  return (
    <section className="mb-10" aria-labelledby="titulo-top-quintetos">
      <div className="mb-7 text-center">
        <div className="inline-flex items-center gap-3 text-liga">
          <Trophy size={30} aria-hidden="true" />
          <h2 id="titulo-top-quintetos" className="text-xl font-extrabold tracking-tight text-tinta md:text-2xl">
            Los 3 mejores quintetos
          </h2>
        </div>
        <p className="mx-auto mt-3 max-w-3xl text-sm font-semibold text-tenue sm:text-base">
          {fase} {temporada} · Base, escolta, alero, ala-pívot y pívot, elegidos entre {elegibles} jugadores.
        </p>
        <p className="mx-auto mt-1 max-w-3xl text-xs text-tenue sm:text-sm">
          El base es quien más asiste, el pívot quien más rebotea, el escolta el mejor anotador, el ala-pívot combina
          rebotes y puntos, y el alero es el más completo. Valoración (VAL) = puntos + rebotes + asistencias por partido.
          Cuentan los jugadores que jugaron al menos el 60% de los partidos de su equipo.
        </p>
      </div>

      {error && (
        <p className="mb-5 rounded-xl border border-error bg-superficie p-3 text-center text-sm font-bold text-error" role="alert">
          {error}
        </p>
      )}

      {ranking.length === 0 ? (
        <div className="rounded-2xl border border-linea bg-superficie p-8 text-center">
          <p className="font-bold text-tinta">Todavía no hay suficientes estadísticas para formar los quintetos.</p>
          <p className="mt-2 text-sm text-tenue">Se necesitan partidos finalizados y jugadores con participación mínima en esta fase.</p>
        </div>
      ) : (
        <>
        <div className="mb-10 space-y-8">
          <div className="rounded-xl border border-linea bg-superficie p-4">
            <p className="text-sm font-bold text-tinta" id="formato-imagenes">Formato de las imágenes</p>
            <div className="mt-3 flex flex-wrap gap-2" role="radiogroup" aria-labelledby="formato-imagenes">
              {(
                [
                  ["horizontal", "Horizontal · post de Instagram", "1920 × 1080"],
                  ["vertical", "Vertical · Reels e Historias", "1080 × 1920"],
                ] as const
              ).map(([valor, nombre, tamano]) => (
                <button
                  key={valor}
                  type="button"
                  role="radio"
                  aria-checked={formato === valor}
                  onClick={() => setFormato(valor)}
                  className={`min-h-11 rounded-xl border px-4 py-2 text-left text-sm font-bold transition ${
                    formato === valor ? "border-liga bg-liga text-liga-texto" : "border-linea text-tinta hover:bg-black/5"
                  }`}
                >
                  {nombre}
                  <span className="block text-xs font-semibold opacity-80">{tamano}</span>
                </button>
              ))}
            </div>
          </div>
          <div>
            <h3 className="mb-3 text-lg font-extrabold text-tinta">Portada · {nombreLiga} Performance Awards</h3>
            <VistaEscalada formato={formato}>
              <PortadaAwards
                formato={formato}
                equipos={equipos}
                patrocinadores={patrocinadores}
                nombreLiga={nombreLiga}
                logo={logo}
                detalle={`${fase} ${temporada}`}
                refCartel={(elemento) => {
                  plantillasRef.current[PORTADA] = elemento;
                }}
              />
            </VistaEscalada>
            <button
              type="button"
              onClick={() => void descargarQuinteto(PORTADA)}
              disabled={descargando !== null}
              className="mt-3 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-liga px-4 py-3 text-sm font-black text-liga-texto transition hover:opacity-90 disabled:cursor-wait disabled:opacity-60 sm:w-auto"
            >
              <Download size={17} aria-hidden="true" />
              {descargando === PORTADA ? "Generando imagen…" : `Descargar portada (${textoMedidas})`}
            </button>
            {esAdministrador && (
            <div className="mt-4 rounded-xl border border-linea bg-superficie p-4">
              <p className="text-sm font-bold text-tinta">Logos de los patrocinadores (opcional, hasta 3)</p>
              <p className="mt-1 text-xs text-tenue">
                Aparecen uno al lado del otro en una placa clara sobre «PERFORMANCE AWARDS», en la portada y en los tres carteles.
                Si un logo tiene fondo negro o blanco, se quita solo (los logos blancos pasan a oscuro para leerse sobre la placa).
                Quedan guardados en la liga: salen en cualquier navegador, en el teléfono y en la app.
              </p>
              {patrocinadores.length > 0 && (
                <ul className="mt-3 flex flex-wrap gap-3">
                  {patrocinadores.map((p, i) => (
                    <li key={i} className="flex items-center gap-2 rounded-lg border border-[#e2b85c] bg-[#fbf7ee] p-2">
                      {/* eslint-disable-next-line @next/next/no-img-element -- vista previa de una imagen local */}
                      <img src={p} alt={`Patrocinador ${i + 1}`} className="h-10 w-auto max-w-40 object-contain" />
                      <button
                        type="button"
                        onClick={() => void quitarPatrocinador(i)}
                        disabled={guardandoLogo}
                        className="min-h-11 rounded-lg px-3 text-sm font-bold text-[#111] hover:bg-black/5"
                        aria-label={`Quitar patrocinador ${i + 1}`}
                      >
                        Quitar
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {patrocinadores.length < 3 && (
                <div className="mt-3">
                  <label className="sr-only" htmlFor="logo-patrocinador">Agregar logo de patrocinador</label>
                  <input
                    id="logo-patrocinador"
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/svg+xml"
                    disabled={guardandoLogo}
                    onChange={(e) => {
                      const archivo = e.target.files?.[0];
                      if (archivo) void cargarPatrocinador(archivo);
                      e.target.value = "";
                    }}
                    className="text-sm text-tenue file:mr-3 file:min-h-11 file:rounded-lg file:border-0 file:bg-liga file:px-4 file:font-bold file:text-liga-texto"
                  />
                </div>
              )}
              {guardandoLogo && <p className="mt-2 text-xs font-bold text-tenue" role="status">Guardando…</p>}
            </div>
            )}
          </div>
          {quintetos.map((grupo, indice) => {
            if (grupo.length === 0) return null;
            const { titulo, equipo } = QUINTETOS[indice];
            return (
              <div key={titulo}>
                <h3 className="mb-3 text-lg font-extrabold text-tinta">
                  {titulo} · All-{nombreLiga} {equipo.charAt(0) + equipo.slice(1).toLowerCase()} Team
                </h3>
                <VistaEscalada formato={formato}>
                  <CartelQuinteto
                    formato={formato}
                    patrocinadores={patrocinadores}
                    jugadores={grupo.map((j) => ({ id: j.id, nombre: j.nombre, foto: j.foto, puesto: datosRol(j.rol).nombre }))}
                    nombreLiga={nombreLiga}
                    logo={logo}
                    equipo={equipo}
                    detalle={`${fase} ${temporada}`}
                    refCartel={(elemento) => {
                      plantillasRef.current[indice] = elemento;
                    }}
                  />
                </VistaEscalada>
                <button
                  type="button"
                  onClick={() => void descargarQuinteto(indice)}
                  disabled={descargando !== null}
                  className="mt-3 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-liga px-4 py-3 text-sm font-black text-liga-texto transition hover:opacity-90 disabled:cursor-wait disabled:opacity-60 sm:w-auto"
                >
                  <Download size={17} aria-hidden="true" />
                  {descargando === indice ? "Generando imagen…" : `Descargar ${titulo} (${textoMedidas})`}
                </button>
              </div>
            );
          })}
        </div>
        <h3 className="mb-4 text-lg font-extrabold text-tinta">Detalle de los quintetos</h3>
        <div className="grid items-start gap-6 lg:grid-cols-3">
          {quintetos.map((grupo, indice) => {
            if (grupo.length === 0) return null;
            const { titulo, acento, suave } = QUINTETOS[indice];
            return (
              <div key={titulo} className="mx-auto w-full max-w-md">
                {/* Tarjeta en pantalla: se adapta al contenido (nada se corta ni se encima). */}
                <article
                  className="overflow-hidden rounded-3xl border border-white/15 text-white shadow-xl"
                  style={{ background: `linear-gradient(160deg, #132b50 0%, #0b1a36 100%)` }}
                  aria-labelledby={`quinteto-${indice}`}
                >
                  <header className="px-5 pb-4 pt-5" style={{ background: suave }}>
                    <p className="text-xs font-bold text-white/70">
                      {nombreLiga} · {fase} {temporada}
                    </p>
                    <h3 id={`quinteto-${indice}`} className="mt-1 text-3xl font-black leading-none" style={{ color: acento }}>
                      {titulo}
                    </h3>
                    <p className="mt-1 text-xs font-semibold text-white/60">
                      Base · Escolta · Alero · Ala-pívot · Pívot
                    </p>
                  </header>
                  <ol className="divide-y divide-white/10">
                    {grupo.map((jugador) => (
                      <li key={jugador.id} className="flex items-center gap-3 px-4 py-3">
                        <span
                          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-black text-[#0b1a36]"
                          style={{ background: acento }}
                          title={datosRol(jugador.rol).nombre}
                        >
                          {datosRol(jugador.rol).corto}
                        </span>
                        <Foto jugador={jugador} tamano={48} borde={acento} />
                        <div className="min-w-0 flex-1">
                          <p className="text-[11px] font-black uppercase tracking-wide" style={{ color: acento }}>
                            {datosRol(jugador.rol).nombre}
                          </p>
                          <p className="text-sm font-black leading-snug [overflow-wrap:anywhere]">{jugador.nombre}</p>
                          <p className="mt-0.5 text-xs text-white/65">
                            {jugador.equipo ?? "Sin equipo"} · {jugador.partidosJugados} de {jugador.juegosEquipo} partidos
                          </p>
                          <p className="mt-1 text-xs font-semibold text-white/80">
                            <Cifra activa={jugador.rol === "escolta"} acento={acento}>{jugador.ppg.toFixed(1)} pts</Cifra> ·{" "}
                            <Cifra activa={jugador.rol === "pivot" || jugador.rol === "alaPivot"} acento={acento}>{jugador.rpg.toFixed(1)} reb</Cifra> ·{" "}
                            <Cifra activa={jugador.rol === "base"} acento={acento}>{jugador.apg.toFixed(1)} ast</Cifra>
                          </p>
                        </div>
                        <div className="shrink-0 text-right">
                          <p className="text-2xl font-black leading-none" style={{ color: acento }}>
                            {jugador.valoracion.toFixed(1)}
                          </p>
                          <p className="mt-1 text-[11px] font-bold text-white/60">VAL</p>
                        </div>
                      </li>
                    ))}
                  </ol>
                </article>

              </div>
            );
          })}
        </div>
        </>
      )}
    </section>
  );
}
