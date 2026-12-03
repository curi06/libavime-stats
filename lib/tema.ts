import type { CSSProperties } from "react";

/** true si es #rgb o #rrggbb. */
export function esHexColor(v: unknown): v is string {
  return typeof v === "string" && /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(v.trim());
}

/** Devuelve v en minúsculas si es hex válido; si no, el respaldo. */
export function colorSeguro(v: string | null | undefined, respaldo: string): string {
  return esHexColor(v) ? v.trim().toLowerCase() : respaldo;
}

function luminancia(hex: string): number {
  let h = hex.replace("#", "");
  if (h.length === 3) h = h.split("").map((c) => c + c).join("");
  const canales = [0, 2, 4].map((i) => {
    const c = parseInt(h.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * canales[0] + 0.7152 * canales[1] + 0.0722 * canales[2];
}

function contraste(l1: number, l2: number): number {
  const [a, b] = l1 > l2 ? [l1, l2] : [l2, l1];
  return (a + 0.05) / (b + 0.05);
}

/** "#ffffff" o "#14171c", el de mayor contraste WCAG sobre el fondo dado. */
export function textoSobre(hex: string): string {
  const lf = luminancia(hex);
  const blanco = contraste(lf, luminancia("#ffffff"));
  const oscuro = contraste(lf, luminancia("#14171c"));
  return blanco >= oscuro ? "#ffffff" : "#14171c";
}

/** Variables CSS de color de la liga (acento principal y secundario). */
export function variablesLiga(liga: {
  color_primario?: string | null;
  color_secundario?: string | null;
}): CSSProperties {
  const l1 = colorSeguro(liga.color_primario, "#1e3a8a");
  const l2 = colorSeguro(liga.color_secundario, "#fbbf24");
  return {
    "--liga": l1,
    "--liga-texto": textoSobre(l1),
    "--liga-2": l2,
    "--liga-2-texto": textoSobre(l2),
  } as Record<string, string> as CSSProperties;
}
