// Colores de los diseños de Instagram según la liga.
//
// Los diseños se dibujaron con la paleta de LIBAVIME: azul marino de fondo,
// dorado y rojo de acento. Para otra liga, cada tono azul toma el matiz de su
// color primario y cada dorado o rojo el de su color secundario, conservando la claridad
// original: el diseño queda igual de legible con otros colores.
//
// En el código, los colores se escriben como `var(--ig-<hex>, #<hex>)`: sin
// tema (LIBAVIME) se ven los originales.

type Hsl = { h: number; s: number; l: number };

function hexARgb(hex: string): [number, number, number] | null {
  const limpio = hex.trim().replace(/^#/, "");
  const completo = limpio.length === 3 ? limpio.split("").map((c) => c + c).join("") : limpio;
  if (!/^[0-9a-f]{6}$/i.test(completo)) return null;
  const n = parseInt(completo, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgbAHsl([r, g, b]: [number, number, number]): Hsl {
  const [rr, gg, bb] = [r / 255, g / 255, b / 255];
  const max = Math.max(rr, gg, bb);
  const min = Math.min(rr, gg, bb);
  const l = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l };
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h =
    max === rr ? ((gg - bb) / d + (gg < bb ? 6 : 0)) * 60 : max === gg ? ((bb - rr) / d + 2) * 60 : ((rr - gg) / d + 4) * 60;
  return { h, s, l };
}

function hslARgb({ h, s, l }: Hsl): [number, number, number] {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  const [r, g, b] =
    h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return [r, g, b].map((v) => Math.round((v + m) * 255)) as [number, number, number];
}

function rgbAHex(rgb: [number, number, number]) {
  return "#" + rgb.map((v) => v.toString(16).padStart(2, "0")).join("");
}

/** Familia del color en la paleta original: azul de fondo o dorado de acento. */
function familia(hsl: Hsl): "fondo" | "acento" | null {
  if (hsl.s < 0.12) return null; // blancos, grises y negros no cambian
  if (hsl.h >= 195 && hsl.h <= 245) return "fondo";
  if (hsl.h >= 25 && hsl.h <= 62) return "acento";
  // El rojo es el color secundario de LIBAVIME: en otra liga, su secundario.
  if (hsl.s >= 0.4 && (hsl.h >= 345 || hsl.h <= 12)) return "acento";
  return null;
}

// Tonos de Tailwind que los diseños usan como azul o dorado.
const TAILWIND: Record<string, string> = {
  "amber-50": "#fffbeb",
  "amber-100": "#fef3c7",
  "amber-200": "#fde68a",
  "amber-300": "#fcd34d",
  "amber-400": "#fbbf24",
  "amber-500": "#f59e0b",
  "yellow-300": "#fde047",
  "yellow-400": "#facc15",
  "red-400": "#f87171",
  "red-500": "#ef4444",
  "red-600": "#dc2626",
  "red-700": "#b91c1c",
  "blue-900": "#1e3a8a",
  "blue-950": "#172554",
};

/** Colores con los que se crea toda liga nueva: si no los cambió, no hay tema propio. */
export function colorPorDefecto(primario: string | null | undefined, secundario: string | null | undefined) {
  return (primario ?? "").toLowerCase() === "#1e3a8a" && (secundario ?? "").toLowerCase() === "#dc2626";
}

export type TemaInstagram = {
  /** Variables CSS para el contenedor del diseño (vacío = colores originales). */
  variables: Record<string, string>;
  /** Color final de un color de la paleta original (para JS, p. ej. el fondo al exportar). */
  color: (hex: string) => string;
};

const SIN_TEMA: TemaInstagram = { variables: {}, color: (hex) => hex };

/**
 * Tema para una liga. `primario` tiñe los fondos azules y `secundario` los
 * dorados. Si la liga no tiene colores propios, se devuelve la paleta original.
 */
export function temaInstagram(
  primario: string | null | undefined,
  secundario: string | null | undefined,
  coloresUsados: string[]
): TemaInstagram {
  const p = primario ? hexARgb(primario) : null;
  if (!p) return SIN_TEMA;
  const base = rgbAHsl(p);
  const s = secundario ? hexARgb(secundario) : null;
  const acento = s ? rgbAHsl(s) : null;

  const cache = new Map<string, string>();
  const color = (hex: string) => {
    const clave = hex.toLowerCase();
    const guardado = cache.get(clave);
    if (guardado) return guardado;
    const rgb = hexARgb(clave);
    let resultado = hex;
    if (rgb) {
      const hsl = rgbAHsl(rgb);
      const tipo = familia(hsl);
      const destino = tipo === "fondo" ? base : tipo === "acento" ? acento : null;
      if (destino) {
        // Matiz de la liga; la saturación sigue a la del color de la liga
        // (un color casi gris da un diseño casi gris), sin pasar la original.
        const saturacion = Math.min(hsl.s, Math.max(destino.s, 0) * (tipo === "fondo" ? 1.1 : 1.2));
        resultado = rgbAHex(hslARgb({ h: destino.h, s: saturacion, l: hsl.l }));
      }
    }
    cache.set(clave, resultado);
    return resultado;
  };

  const variables: Record<string, string> = {};
  for (const hex of coloresUsados) {
    const limpio = hex.toLowerCase().replace(/^#/, "");
    const final = color(`#${limpio}`);
    variables[`--ig-${limpio}`] = final;
    const rgb = hexARgb(final)!;
    variables[`--ig-rgb-${limpio}`] = rgb.join(" ");
  }
  for (const [nombre, hex] of Object.entries(TAILWIND)) {
    variables[`--color-${nombre}`] = color(hex);
  }
  return { variables, color };
}

/**
 * Colores de la tarjeta de un equipo a partir de su color: fondo del color,
 * borde y acento más claros y texto legible encima. `null` si no tiene color.
 */
export function coloresEquipoInstagram(...opciones: (string | null | undefined)[]) {
  // El color puede venir como código (#16a34a) o como nombre ("Verde"): se usa el primer código válido.
  const rgb = opciones.map((o) => (o ? hexARgb(o) : null)).find((v) => v !== null) ?? null;
  if (!rgb) return null;
  const mezclar = (blanco: number) =>
    rgbAHex(rgb.map((v) => Math.round(v + (255 - v) * blanco)) as [number, number, number]);
  const [r, g, b] = rgb.map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  const claro = 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.45;
  return {
    fondo: rgbAHex(rgb),
    borde: mezclar(0.55),
    acento: claro ? "#1c1917" : mezclar(0.75),
    texto: claro ? "#1c1917" : "#ffffff",
  };
}
