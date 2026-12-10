"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

/** Jugador del cartel: lo mínimo para dibujarlo. */
export type JugadorCartel = { id: number; nombre: string | null; foto: string | null; puesto: string };

export const ANCHO_CARTEL = 1920;
export const ALTO_CARTEL = 1080;

/**
 * Formatos de las imágenes: horizontal 1920 × 1080 (post de Instagram) y
 * vertical 1080 × 1920 (Reels e Historias usan la misma medida, 9:16).
 */
export type FormatoCartel = "horizontal" | "vertical";
export const MEDIDAS_CARTEL: Record<FormatoCartel, { ancho: number; alto: number }> = {
  horizontal: { ancho: 1920, alto: 1080 },
  vertical: { ancho: 1080, alto: 1920 },
};
/**
 * En Reels e Historias Instagram tapa la parte de arriba (perfil) y la de
 * abajo (texto y botones): lo importante del vertical va entre estas alturas.
 */
const ZONA_SEGURA_V = { arriba: 150, abajo: 1920 - 170 };
const ALTO_FOTOS = 690;

const DORADO = "linear-gradient(180deg, #fff3c4 0%, #f5d27a 28%, #c9962f 62%, #8a6420 100%)";
const DISPLAY = "var(--font-marcador), 'Arial Narrow', sans-serif";

const fotoValida = (foto: string | null) =>
  foto && (foto.startsWith("http") || foto.startsWith("/")) ? foto : null;

/** Ancho de cada franja del cartel. */
const ANCHO_FRANJA = ANCHO_CARTEL / 5;
/** Encuadre de referencia en la franja: ancho de la cara y altura de las mejillas. */
const ANCHO_CARA = 176;
const ALTURA_MEJILLAS = 260;

type Encuadre = { ancho: number; izquierda: number; arriba: number };

/** Marco donde va la foto: tamaño de la franja, ancho deseado de la cara y altura de las mejillas. */
type Marco = { ancho: number; alto: number; cara: number; mejillas: number };
const MARCO_QUINTETO: Marco = { ancho: ANCHO_FRANJA, alto: ALTO_FOTOS, cara: ANCHO_CARA, mejillas: ALTURA_MEJILLAS };
const encuadreBase = (m: Marco): Encuadre => ({ ancho: m.ancho * 2.6, izquierda: -m.ancho * 0.8, arriba: -44 * (m.alto / ALTO_FOTOS) });

/** ¿Es tono de piel? (YCbCr: vale para pieles claras y oscuras). */
function esPiel(r: number, g: number, b: number) {
  const y = 0.299 * r + 0.587 * g + 0.114 * b;
  const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
  const cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;
  return cb >= 77 && cb <= 127 && cr >= 137 && cr <= 175 && y > 40;
}

/**
 * Mide la cara del jugador en su foto (fondo liso del color del equipo) para
 * que todas salgan del mismo tamaño y a la misma altura, aunque las fotos
 * vengan más cerca o más lejos: busca la coronilla (primera fila distinta del
 * fondo en la franja central) y, solo en la zona de la cara justo debajo, la
 * fila con más piel seguida (las mejillas). Probado con las 43 fotos de LIBAVIME.
 */
function medirEncuadre(imagen: HTMLImageElement, marco: Marco = MARCO_QUINTETO): Encuadre | null {
  const W = 135;
  const H = Math.round((W * imagen.naturalHeight) / imagen.naturalWidth);
  if (!H) return null;
  const lienzo = document.createElement("canvas");
  lienzo.width = W;
  lienzo.height = H;
  const ctx = lienzo.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(imagen, 0, 0, W, H);
  let datos: Uint8ClampedArray;
  try {
    datos = ctx.getImageData(0, 0, W, H).data;
  } catch {
    return null; // foto sin permiso de lectura (CORS): se usa el encuadre por defecto
  }
  const px = (x: number, y: number) => {
    const i = (y * W + x) * 4;
    return [datos[i], datos[i + 1], datos[i + 2]] as const;
  };
  const piel = (x: number, y: number) => esPiel(...px(x, y));
  // Color de fondo: promedio de la esquina superior izquierda.
  const fondo = [0, 0, 0];
  for (let y = 0; y < 6; y++) for (let x = 0; x < 6; x++) px(x, y).forEach((v, k) => (fondo[k] += v / 36));
  const distinto = (x: number, y: number) => {
    const [r, g, b] = px(x, y);
    return Math.hypot(r - fondo[0], g - fondo[1], b - fondo[2]) > 70;
  };
  const x0 = Math.round(W * 0.3);
  const x1 = Math.round(W * 0.7);
  // Coronilla.
  let coronilla = -1;
  for (let y = 2; y < H * 0.6 && coronilla < 0; y++) {
    let n = 0;
    for (let x = x0; x <= x1; x++) if (distinto(x, y)) n++;
    if (n >= 3) coronilla = y;
  }
  if (coronilla < 0) return null;
  // Mejillas: la fila más ancha de piel, solo en la zona de la cara (sin llegar a los hombros).
  let ancho = 0;
  let filaCara = -1;
  let centro = W / 2;
  for (let y = coronilla; y < Math.min(H, coronilla + H * 0.12); y++) {
    let cx = -1;
    for (let x = x0, mejor = Infinity; x <= x1; x++) {
      if (piel(x, y) && Math.abs(x - W / 2) < mejor) {
        mejor = Math.abs(x - W / 2);
        cx = x;
      }
    }
    if (cx < 0) continue;
    let izq = cx;
    let der = cx;
    for (let hueco = 0; izq > 0; ) {
      if (piel(izq - 1, y)) { izq--; hueco = 0; } else if (hueco < 1) { izq--; hueco++; } else break;
    }
    for (let hueco = 0; der < W - 1; ) {
      if (piel(der + 1, y)) { der++; hueco = 0; } else if (hueco < 1) { der++; hueco++; } else break;
    }
    const w = der - izq + 1;
    if (w > ancho && w < W * 0.45) {
      ancho = w;
      filaCara = y;
      centro = (izq + der + 1) / 2;
    }
  }
  if (ancho < 4) return null;

  // Escala: px del cartel por cada px de la miniatura medida.
  // Nunca más pequeña que la franja: la foto siempre la cubre entera.
  const escala = Math.max(marco.cara / ancho, marco.alto / H, marco.ancho / W);
  const altoFoto = H * escala;
  const anchoFoto = W * escala;
  // La foto siempre cubre toda la franja (sin huecos arriba ni a los lados).
  const arriba = Math.min(0, Math.max(marco.alto - altoFoto, marco.mejillas - filaCara * escala));
  const izquierda = Math.min(0, Math.max(marco.ancho - anchoFoto, marco.ancho / 2 - centro * escala));
  return { ancho: anchoFoto, izquierda, arriba };
}

/** Foto del jugador con el rostro encuadrado (medido al cargar). */
function FotoEncuadrada({ foto, marco = MARCO_QUINTETO }: { foto: string; marco?: Marco }) {
  const [encuadre, setEncuadre] = useState<Encuadre>(() => encuadreBase(marco));
  return (
    // eslint-disable-next-line @next/next/no-img-element -- la exportación con html-to-image necesita <img> directo
    <img
      src={foto}
      alt=""
      crossOrigin="anonymous"
      onLoad={(e) => {
        const medido = medirEncuadre(e.currentTarget, marco);
        if (medido) setEncuadre(medido);
      }}
      style={{ position: "absolute", width: encuadre.ancho, maxWidth: "none", left: encuadre.izquierda, top: encuadre.arriba }}
    />
  );
}

const iniciales = (nombre: string) =>
  nombre
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p.charAt(0))
    .join("")
    .toUpperCase();

/**
 * Cartel 1920 × 1080 al estilo de los premios de fin de temporada: cinco
 * franjas con el rostro de cada jugador arriba; abajo el escudo y el nombre
 * de la liga, "PERFORMANCE AWARDS" y "ALL-<LIGA> <EQUIPO> TEAM".
 * Las fotos de los jugadores son 1080 × 1350 con el rostro a ~26% de la
 * altura: se amplían al 260% y se encuadra la cara, como en la referencia.
 */
export function CartelQuinteto({
  patrocinadores = [],
  jugadores,
  nombreLiga,
  logo,
  equipo,
  detalle,
  refCartel,
  formato = "horizontal",
}: {
  formato?: FormatoCartel;
  jugadores: JugadorCartel[];
  nombreLiga: string;
  logo: string;
  /** Logos de los patrocinadores: si hay, sustituyen al nombre de la liga sobre "PERFORMANCE AWARDS". */
  patrocinadores?: string[];
  /** "FIRST", "SECOND" o "THIRD". */
  equipo: string;
  /** Línea pequeña de contexto, p. ej. "Serie regular 2026". */
  detalle: string;
  refCartel?: (elemento: HTMLDivElement | null) => void;
}) {
  const liga = nombreLiga.toUpperCase();
  if (formato === "vertical") {
    return (
      <CartelQuintetoVertical
        jugadores={jugadores}
        liga={liga}
        logo={logo}
        patrocinadores={patrocinadores}
        equipo={equipo}
        detalle={detalle}
        refCartel={refCartel}
      />
    );
  }
  return (
    <div
      ref={refCartel}
      style={{
        position: "relative",
        width: ANCHO_CARTEL,
        height: ALTO_CARTEL,
        overflow: "hidden",
        background: "#050505",
        color: "#fff",
        fontFamily: "var(--font-sans), sans-serif",
      }}
    >
      {/* Franjas doradas diagonales de la parte baja y brillo de las esquinas */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          background: [
            "radial-gradient(ellipse at 0% 100%, rgba(201,150,47,0.55) 0%, transparent 38%)",
            "radial-gradient(ellipse at 100% 100%, rgba(201,150,47,0.35) 0%, transparent 34%)",
            "repeating-linear-gradient(118deg, transparent 0 70px, rgba(245,210,122,0.07) 70px 76px, transparent 76px 150px, rgba(255,255,255,0.05) 150px 153px)",
          ].join(","),
        }}
      />

      {/* Línea dorada superior */}
      <div style={{ position: "absolute", top: 0, left: 0, right: 0, height: 8, background: "linear-gradient(90deg,#7a5a1e,#f5d27a,#b8862b,#f5d27a,#7a5a1e)" }} />

      {/* Cinco franjas con el rostro de cada jugador */}
      <div style={{ position: "absolute", top: 8, left: 0, width: ANCHO_CARTEL, height: ALTO_FOTOS, display: "flex" }}>
        {jugadores.map((jugador, i) => {
          const foto = fotoValida(jugador.foto);
          return (
            <div
              key={jugador.id}
              style={{
                position: "relative",
                flex: 1,
                overflow: "hidden",
                background: "linear-gradient(180deg,#2a2a2a,#111)",
                borderLeft: i === 0 ? "none" : "3px solid #0b0b0b",
              }}
            >
              {foto ? (
                <FotoEncuadrada foto={foto} />
              ) : (
                <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", fontFamily: DISPLAY, fontWeight: 900, fontSize: 160, color: "rgba(255,255,255,0.25)" }}>
                  {iniciales(jugador.nombre ?? "")}
                </div>
              )}
              {/* Fundido inferior hacia el negro del cartel */}
              <div data-sobre-foto style={{ position: "absolute", inset: 0, background: "linear-gradient(180deg, transparent 58%, rgba(5,5,5,0.75) 82%, #050505 100%)" }} />
              {/* Puesto y nombre */}
              <div data-sobre-foto style={{ position: "absolute", left: 0, right: 0, bottom: 18, textAlign: "center", padding: "0 14px" }}>
                <p style={{ fontSize: 22, fontWeight: 800, letterSpacing: 4, color: "#f5d27a", textTransform: "uppercase" }}>{jugador.puesto}</p>
                <p style={{ fontFamily: DISPLAY, fontWeight: 900, fontSize: 44, lineHeight: 1, textTransform: "uppercase", marginTop: 4 }}>
                  {jugador.nombre}
                </p>
              </div>
            </div>
          );
        })}
      </div>

      {/* Abajo a la izquierda: escudo, nombre de la liga y PERFORMANCE AWARDS */}
      <div style={{ position: "absolute", left: 70, top: ALTO_FOTOS + 30, display: "flex", alignItems: "center", gap: 26 }}>
        {/* eslint-disable-next-line @next/next/no-img-element -- la exportación con html-to-image necesita <img> directo */}
        <img src={logo} alt="" crossOrigin="anonymous" style={{ height: 330, width: "auto", maxWidth: 260, objectFit: "contain" }} />
        <div style={{ transform: "skewX(-7deg)" }}>
          {patrocinadores.length > 0 ? (
            <FilaPatrocinadores logos={patrocinadores} alto={64} anchoMax={patrocinadores.length > 1 ? 230 : 380} />
          ) : (
            <p style={{ fontFamily: DISPLAY, fontWeight: 900, fontSize: 66, lineHeight: 0.9, letterSpacing: 6 }}>{liga}</p>
          )}
          <p style={{ fontFamily: DISPLAY, fontWeight: 900, fontSize: 104, lineHeight: 0.86, marginTop: 10 }}>PERFORMANCE</p>
          <p style={{ fontFamily: DISPLAY, fontWeight: 900, fontSize: 104, lineHeight: 0.86 }}>AWARDS</p>
        </div>
      </div>

      {/* Abajo a la derecha: ALL-<LIGA> y el equipo */}
      <div style={{ position: "absolute", right: 90, top: ALTO_FOTOS + 40, textAlign: "center", transform: "skewX(-7deg)" }}>
        <p style={{ fontSize: 26, fontWeight: 800, letterSpacing: 8, color: "#f5d27a", textTransform: "uppercase" }}>{detalle}</p>
        <p
          style={{
            fontFamily: DISPLAY,
            fontWeight: 900,
            fontSize: 132,
            lineHeight: 0.95,
            marginTop: 6,
            backgroundImage: DORADO,
            WebkitBackgroundClip: "text",
            backgroundClip: "text",
            color: "transparent",
          }}
        >
          ALL-{liga}
        </p>
        <p style={{ fontFamily: DISPLAY, fontWeight: 900, fontSize: 112, lineHeight: 0.95, letterSpacing: 4 }}>{equipo} TEAM</p>
      </div>
    </div>
  );
}

/** Fondo común de los carteles: brillo dorado y franjas diagonales. */
const FONDO_CARTEL = [
  "radial-gradient(ellipse at 50% 100%, rgba(201,150,47,0.45) 0%, transparent 40%)",
  "radial-gradient(ellipse at 50% 0%, rgba(201,150,47,0.25) 0%, transparent 30%)",
  "repeating-linear-gradient(118deg, transparent 0 70px, rgba(245,210,122,0.07) 70px 76px, transparent 76px 150px, rgba(255,255,255,0.05) 150px 153px)",
].join(",");
const LINEA_DORADA = "linear-gradient(90deg,#7a5a1e,#f5d27a,#b8862b,#f5d27a,#7a5a1e)";

/** Texto con el degradado dorado. */
const textoDorado = { backgroundImage: DORADO, WebkitBackgroundClip: "text", backgroundClip: "text", color: "transparent" } as const;

/** Celdas de fotos del vertical: fila de 3 y fila de 2, con la cara del mismo tamaño en todas. */
const ALTO_CELDA_V = 480;
const marcoVertical = (ancho: number): Marco => ({ ancho, alto: ALTO_CELDA_V, cara: ANCHO_CARA, mejillas: 190 });

function CeldaJugador({ jugador, ancho, borde }: { jugador: JugadorCartel; ancho: number; borde: boolean }) {
  const foto = fotoValida(jugador.foto);
  return (
    <div
      style={{
        position: "relative",
        width: ancho,
        height: ALTO_CELDA_V,
        overflow: "hidden",
        background: "linear-gradient(180deg,#2a2a2a,#111)",
        borderLeft: borde ? "3px solid #0b0b0b" : "none",
      }}
    >
      {foto ? (
        <FotoEncuadrada foto={foto} marco={marcoVertical(ancho)} />
      ) : (
        <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", fontFamily: DISPLAY, fontWeight: 900, fontSize: 140, color: "rgba(255,255,255,0.25)" }}>
          {iniciales(jugador.nombre ?? "")}
        </div>
      )}
      <div data-sobre-foto style={{ position: "absolute", inset: 0, background: "linear-gradient(180deg, transparent 55%, rgba(5,5,5,0.78) 80%, #050505 100%)" }} />
      <div data-sobre-foto style={{ position: "absolute", left: 0, right: 0, bottom: 16, textAlign: "center", padding: "0 12px" }}>
        <p style={{ fontSize: 20, fontWeight: 800, letterSpacing: 4, color: "#f5d27a", textTransform: "uppercase" }}>{jugador.puesto}</p>
        <p style={{ fontFamily: DISPLAY, fontWeight: 900, fontSize: 40, lineHeight: 1, textTransform: "uppercase", marginTop: 4 }}>{jugador.nombre}</p>
      </div>
    </div>
  );
}

/**
 * Cartel vertical 1080 × 1920 (Reels e Historias): arriba el escudo y
 * "ALL-<LIGA> <EQUIPO> TEAM"; en medio los cinco jugadores (3 + 2); abajo
 * los patrocinadores y "PERFORMANCE AWARDS". Todo dentro de la zona segura.
 */
function CartelQuintetoVertical({
  jugadores,
  liga,
  logo,
  patrocinadores,
  equipo,
  detalle,
  refCartel,
}: {
  jugadores: JugadorCartel[];
  liga: string;
  logo: string;
  patrocinadores: string[];
  equipo: string;
  detalle: string;
  refCartel?: (elemento: HTMLDivElement | null) => void;
}) {
  const { ancho, alto } = MEDIDAS_CARTEL.vertical;
  const filas = [jugadores.slice(0, 3), jugadores.slice(3)];
  const TOP_FOTOS = 520;
  return (
    <div ref={refCartel} style={{ position: "relative", width: ancho, height: alto, overflow: "hidden", background: "#050505", color: "#fff", fontFamily: "var(--font-sans), sans-serif" }}>
      <div style={{ position: "absolute", inset: 0, background: FONDO_CARTEL }} />
      <div style={{ position: "absolute", top: 0, left: 0, right: 0, height: 8, background: LINEA_DORADA }} />

      {/* Encabezado: escudo y equipo ideal */}
      <div style={{ position: "absolute", left: 0, right: 0, top: ZONA_SEGURA_V.arriba, height: TOP_FOTOS - ZONA_SEGURA_V.arriba - 20, display: "flex", alignItems: "center", justifyContent: "center", gap: 30 }}>
        {/* eslint-disable-next-line @next/next/no-img-element -- la exportación con html-to-image necesita <img> directo */}
        <img src={logo} alt="" crossOrigin="anonymous" style={{ height: 300, width: "auto", maxWidth: 240, objectFit: "contain" }} />
        <div style={{ textAlign: "center", transform: "skewX(-7deg)" }}>
          <p style={{ fontSize: 24, fontWeight: 800, letterSpacing: 7, color: "#f5d27a", textTransform: "uppercase" }}>{detalle}</p>
          <p style={{ fontFamily: DISPLAY, fontWeight: 900, fontSize: 112, lineHeight: 0.95, marginTop: 6, ...textoDorado }}>ALL-{liga}</p>
          <p style={{ fontFamily: DISPLAY, fontWeight: 900, fontSize: 100, lineHeight: 0.95, letterSpacing: 3 }}>{equipo} TEAM</p>
        </div>
      </div>

      {/* Jugadores: fila de 3 y fila de 2 */}
      <div style={{ position: "absolute", left: 0, top: TOP_FOTOS, width: ancho }}>
        {filas.map((fila, f) => (
          <div key={f} style={{ display: "flex", marginTop: f === 0 ? 0 : 6 }}>
            {fila.map((jugador, i) => (
              <CeldaJugador key={jugador.id} jugador={jugador} ancho={ancho / fila.length} borde={i > 0} />
            ))}
          </div>
        ))}
      </div>

      {/* Pie: patrocinadores y PERFORMANCE AWARDS */}
      <div style={{ position: "absolute", left: 0, right: 0, top: TOP_FOTOS + ALTO_CELDA_V * 2 + 6, bottom: alto - ZONA_SEGURA_V.abajo, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", transform: "skewX(-7deg)" }}>
        {patrocinadores.length > 0 ? (
          <FilaPatrocinadores logos={patrocinadores} alto={patrocinadores.length > 1 ? 72 : 86} anchoMax={patrocinadores.length > 1 ? 300 : 460} centrada />
        ) : (
          <p style={{ fontFamily: DISPLAY, fontWeight: 900, fontSize: 60, lineHeight: 0.9, letterSpacing: 6, marginBottom: 10 }}>{liga}</p>
        )}
        <p style={{ fontFamily: DISPLAY, fontWeight: 900, fontSize: 104, lineHeight: 0.9 }}>PERFORMANCE AWARDS</p>
      </div>
    </div>
  );
}

/**
 * Portada vertical 1080 × 1920 (Reels e Historias): arriba el escudo y
 * "PERFORMANCE AWARDS"; en medio los equipos en cuadrícula de 2 columnas;
 * abajo los equipos ideales y los patrocinadores.
 */
function PortadaAwardsVertical({
  equipos,
  liga,
  logo,
  patrocinadores,
  detalle,
  refCartel,
}: {
  equipos: EquipoPortada[];
  liga: string;
  logo: string;
  patrocinadores: string[];
  detalle: string;
  refCartel?: (elemento: HTMLDivElement | null) => void;
}) {
  const { ancho, alto } = MEDIDAS_CARTEL.vertical;
  const TOP_EQUIPOS = 480;
  const columnas = 2;
  const filas = Math.max(1, Math.ceil(equipos.length / columnas));
  const ALTO_EQUIPOS = 980;
  const altoFila = ALTO_EQUIPOS / filas;
  const medallon = Math.min(360, Math.round(altoFila - 110), Math.round((ancho / columnas) * 0.8));
  return (
    <div ref={refCartel} style={{ position: "relative", width: ancho, height: alto, overflow: "hidden", background: "#050505", color: "#fff", fontFamily: "var(--font-sans), sans-serif" }}>
      <div style={{ position: "absolute", inset: 0, background: FONDO_CARTEL }} />
      <div style={{ position: "absolute", top: 0, left: 0, right: 0, height: 8, background: LINEA_DORADA }} />

      {/* Encabezado: escudo y título */}
      <div style={{ position: "absolute", left: 0, right: 0, top: ZONA_SEGURA_V.arriba, height: TOP_EQUIPOS - ZONA_SEGURA_V.arriba - 20, display: "flex", alignItems: "center", justifyContent: "center", gap: 30 }}>
        {/* eslint-disable-next-line @next/next/no-img-element -- la exportación con html-to-image necesita <img> directo */}
        <img src={logo} alt="" crossOrigin="anonymous" style={{ height: 290, width: "auto", maxWidth: 230, objectFit: "contain" }} />
        <div style={{ transform: "skewX(-7deg)" }}>
          <p style={{ fontFamily: DISPLAY, fontWeight: 900, fontSize: 118, lineHeight: 0.86, ...textoDorado }}>PERFORMANCE</p>
          <p style={{ fontFamily: DISPLAY, fontWeight: 900, fontSize: 118, lineHeight: 0.86, ...textoDorado }}>AWARDS</p>
        </div>
      </div>

      {/* Equipos en cuadrícula, cada uno con su color */}
      <div style={{ position: "absolute", left: 0, top: TOP_EQUIPOS, width: ancho, height: ALTO_EQUIPOS, display: "flex", flexWrap: "wrap" }}>
        {equipos.map((equipo, i) => (
          <div
            key={equipo.id}
            style={{
              width: ancho / columnas,
              height: altoFila,
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              gap: 14,
              background: `linear-gradient(180deg, ${equipo.color ?? "#333"} 0%, ${equipo.color ?? "#333"}cc 50%, #050505 100%)`,
              borderLeft: i % columnas === 0 ? "none" : "3px solid #0b0b0b",
              borderTop: i < columnas ? "none" : "3px solid #0b0b0b",
            }}
          >
            <MedallonEquipo logo={equipo.logo} tamano={medallon} />
            <p style={{ fontFamily: DISPLAY, fontWeight: 900, fontSize: 50, lineHeight: 1, letterSpacing: 3, textTransform: "uppercase" }}>{equipo.nombre}</p>
          </div>
        ))}
      </div>

      {/* Pie: equipos ideales y patrocinadores */}
      <div style={{ position: "absolute", left: 0, right: 0, top: TOP_EQUIPOS + ALTO_EQUIPOS, bottom: alto - ZONA_SEGURA_V.abajo, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", textAlign: "center", transform: "skewX(-7deg)" }}>
        <p style={{ fontSize: 26, fontWeight: 800, letterSpacing: 7, color: "#f5d27a", textTransform: "uppercase" }}>{detalle}</p>
        <p style={{ fontFamily: DISPLAY, fontWeight: 900, fontSize: 50, lineHeight: 1, marginTop: 8, marginBottom: patrocinadores.length > 0 ? 22 : 0, letterSpacing: 2 }}>
          ALL-{liga} FIRST · SECOND · THIRD TEAM
        </p>
        {patrocinadores.length > 0 && (
          <FilaPatrocinadores logos={patrocinadores} alto={patrocinadores.length > 1 ? 76 : 90} anchoMax={patrocinadores.length > 1 ? 300 : 460} centrada />
        )}
      </div>
    </div>
  );
}

/**
 * Placa clara de patrocinadores: los logos uno al lado del otro, con sus
 * colores originales, separados por una línea fina; aro dorado como los
 * medallones. No lleva la inclinación del título.
 */
function FilaPatrocinadores({ logos, alto, anchoMax, centrada = false }: { logos: string[]; alto: number; anchoMax: number; centrada?: boolean }) {
  return (
    <div style={{ display: "flex", justifyContent: centrada ? "center" : "flex-start", marginBottom: 14, transform: "skewX(7deg)", transformOrigin: centrada ? "center bottom" : "left bottom" }}>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: Math.round(alto * 0.35),
          padding: `${Math.round(alto * 0.16)}px ${Math.round(alto * 0.36)}px`,
          background: "linear-gradient(180deg,#fffdf8,#f4ecdb)",
          border: "4px solid #e2b85c",
          borderRadius: Math.round(alto * 0.22),
          boxShadow: "0 10px 28px rgba(0,0,0,0.45)",
        }}
      >
        {logos.map((src, i) => (
          <div key={i} style={{ display: "flex", alignItems: "center", gap: Math.round(alto * 0.35) }}>
            {i > 0 && <span style={{ width: 2, height: alto * 0.75, background: "rgba(122,90,30,0.45)" }} />}
            {/* eslint-disable-next-line @next/next/no-img-element -- la exportación con html-to-image necesita <img> directo */}
            <img src={src} alt="" crossOrigin="anonymous" style={{ height: alto, width: "auto", maxWidth: anchoMax, objectFit: "contain", display: "block" }} />
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * Medallón del logo de un equipo: el logo va con margen (nada toca el aro) y
 * el fondo del círculo toma el color del fondo del propio logo (esquina
 * superior izquierda), para que los logos con fondo de color no se vean como
 * un cuadro dentro del círculo.
 */
function MedallonEquipo({ logo, tamano }: { logo: string; tamano: number }) {
  // Fondo claro (blanco/gris): el logo va con margen sobre un círculo de su mismo tono.
  // Fondo de color (oscuro, rojo…): el logo llena el círculo (si no, se vería un cuadro).
  const [estilo, setEstilo] = useState<{ fondo: string; llenar: boolean }>({ fondo: "#ffffff", llenar: false });
  return (
    <div
      style={{
        width: tamano,
        height: tamano,
        borderRadius: "50%",
        background: estilo.fondo,
        border: "8px solid #e2b85c",
        boxShadow: "0 0 0 4px rgba(0,0,0,0.35), 0 18px 40px rgba(0,0,0,0.55)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        overflow: "hidden",
      }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- la exportación con html-to-image necesita <img> directo */}
      <img
        src={logo}
        alt=""
        crossOrigin="anonymous"
        onLoad={(e) => {
          try {
            const img = e.currentTarget;
            const lienzo = document.createElement("canvas");
            lienzo.width = 1;
            lienzo.height = 1;
            const ctx = lienzo.getContext("2d");
            if (!ctx) return;
            // Se mide un poco hacia dentro (8%) para saltar un posible borde blanco del archivo.
            const x = Math.round(img.naturalWidth * 0.08);
            const y = Math.round(img.naturalHeight * 0.08);
            ctx.drawImage(img, x, y, 6, 6, 0, 0, 1, 1);
            const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
            const claro = (r + g + b) / 3 > 200;
            setEstilo({ fondo: claro ? `rgb(${r}, ${g}, ${b})` : "#111", llenar: !claro });
          } catch {
            /* logo sin permiso de lectura: fondo blanco con margen */
          }
        }}
        style={
          estilo.llenar
            ? { width: "100%", height: "100%", objectFit: "cover" }
            : { width: "90%", height: "90%", objectFit: "contain" }
        }
      />
    </div>
  );
}

/** Equipo de la portada: nombre, logo y color. */
export type EquipoPortada = { id: number; nombre: string; logo: string; color: string | null };

/**
 * Portada 1920 × 1080 para presentar los premios: arriba una franja por
 * equipo con su logo en un medallón (los logos tienen fondo blanco); abajo el
 * escudo de la liga, el logo del patrocinador (si lo hay), "PERFORMANCE
 * AWARDS" y la lista de equipos ideales.
 */
export function PortadaAwards({
  equipos,
  nombreLiga,
  logo,
  patrocinadores = [],
  detalle,
  refCartel,
  formato = "horizontal",
}: {
  formato?: FormatoCartel;
  equipos: EquipoPortada[];
  nombreLiga: string;
  logo: string;
  /** Logos de los patrocinadores; sin ellos, ese espacio no se muestra. */
  patrocinadores?: string[];
  detalle: string;
  refCartel?: (elemento: HTMLDivElement | null) => void;
}) {
  const liga = nombreLiga.toUpperCase();
  if (formato === "vertical") {
    return <PortadaAwardsVertical equipos={equipos} liga={liga} logo={logo} patrocinadores={patrocinadores} detalle={detalle} refCartel={refCartel} />;
  }
  const ALTO_EQUIPOS = 520;
  const medallon = Math.min(410, Math.round((ANCHO_CARTEL / Math.max(equipos.length, 1)) * 0.85));
  return (
    <div
      ref={refCartel}
      style={{ position: "relative", width: ANCHO_CARTEL, height: ALTO_CARTEL, overflow: "hidden", background: "#050505", color: "#fff", fontFamily: "var(--font-sans), sans-serif" }}
    >
      <div
        style={{
          position: "absolute",
          inset: 0,
          background: [
            "radial-gradient(ellipse at 50% 100%, rgba(201,150,47,0.45) 0%, transparent 45%)",
            "repeating-linear-gradient(118deg, transparent 0 70px, rgba(245,210,122,0.07) 70px 76px, transparent 76px 150px, rgba(255,255,255,0.05) 150px 153px)",
          ].join(","),
        }}
      />
      <div style={{ position: "absolute", top: 0, left: 0, right: 0, height: 8, background: "linear-gradient(90deg,#7a5a1e,#f5d27a,#b8862b,#f5d27a,#7a5a1e)" }} />

      {/* Una franja por equipo, con su color y su logo en un medallón */}
      <div style={{ position: "absolute", top: 8, left: 0, width: ANCHO_CARTEL, height: ALTO_EQUIPOS, display: "flex" }}>
        {equipos.map((equipo, i) => (
          <div
            key={equipo.id}
            style={{
              position: "relative",
              flex: 1,
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              gap: 14,
              background: `linear-gradient(180deg, ${equipo.color ?? "#333"} 0%, ${equipo.color ?? "#333"}cc 45%, #050505 100%)`,
              borderLeft: i === 0 ? "none" : "3px solid #0b0b0b",
            }}
          >
            <MedallonEquipo logo={equipo.logo} tamano={medallon} />
            <p style={{ fontFamily: DISPLAY, fontWeight: 900, fontSize: 52, lineHeight: 1, letterSpacing: 3, textTransform: "uppercase" }}>
              {equipo.nombre}
            </p>
          </div>
        ))}
      </div>

      {/* Título */}
      <div style={{ position: "absolute", left: 0, right: 0, top: ALTO_EQUIPOS + 8, bottom: 20, display: "flex", alignItems: "center", justifyContent: "center", gap: 44 }}>
        {/* eslint-disable-next-line @next/next/no-img-element -- la exportación con html-to-image necesita <img> directo */}
        <img src={logo} alt="" crossOrigin="anonymous" style={{ height: 380, width: "auto", maxWidth: 280, objectFit: "contain" }} />
        <div style={{ transform: "skewX(-7deg)" }}>
          {patrocinadores.length > 0 && (
            <FilaPatrocinadores logos={patrocinadores} alto={patrocinadores.length > 1 ? 96 : 112} anchoMax={patrocinadores.length > 1 ? 360 : 520} />
          )}
          <p
            style={{
              fontFamily: DISPLAY,
              fontWeight: 900,
              fontSize: 140,
              lineHeight: 0.9,
              backgroundImage: DORADO,
              WebkitBackgroundClip: "text",
              backgroundClip: "text",
              color: "transparent",
            }}
          >
            PERFORMANCE AWARDS
          </p>
          <p style={{ fontSize: 30, fontWeight: 800, letterSpacing: 8, color: "#f5d27a", textTransform: "uppercase", marginTop: 18 }}>{detalle}</p>
          <p style={{ fontFamily: DISPLAY, fontWeight: 900, fontSize: 52, lineHeight: 1, marginTop: 10, letterSpacing: 2 }}>
            ALL-{liga} FIRST · SECOND · THIRD TEAM
          </p>
        </div>
      </div>
    </div>
  );
}

/** Muestra el cartel reducido al ancho disponible (el cartel real conserva su tamaño). */
export function VistaEscalada({ children, formato = "horizontal" }: { children: ReactNode; formato?: FormatoCartel }) {
  const { ancho: ANCHO, alto: ALTO } = MEDIDAS_CARTEL[formato];
  const contenedor = useRef<HTMLDivElement>(null);
  const [escala, setEscala] = useState(0.2);
  useEffect(() => {
    const elemento = contenedor.current;
    if (!elemento) return;
    const medir = () => setEscala(elemento.clientWidth / ANCHO);
    medir();
    const observador = new ResizeObserver(medir);
    observador.observe(elemento);
    return () => observador.disconnect();
  }, [ANCHO]);
  return (
    <div
      ref={contenedor}
      className={`w-full overflow-hidden rounded-2xl shadow-xl ${formato === "vertical" ? "mx-auto max-w-sm" : ""}`}
      style={{ height: ALTO * escala }}
    >
      <div style={{ width: ANCHO, height: ALTO, transform: `scale(${escala})`, transformOrigin: "top left" }}>{children}</div>
    </div>
  );
}
