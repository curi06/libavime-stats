/** Imágenes que aceptan los buckets de Storage (coincide con la migración 011). */
export const TIPOS_IMAGEN = ["image/jpeg", "image/png", "image/webp", "image/gif"] as const;
export const MAX_IMAGEN_BYTES = 5 * 1024 * 1024;
export const ACCEPT_IMAGEN = TIPOS_IMAGEN.join(",");

const EXTENSIONES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
};

/** Devuelve un mensaje de error en español, o null si el archivo es válido. */
export function validarImagen(file: File): string | null {
  if (!(TIPOS_IMAGEN as readonly string[]).includes(file.type)) {
    return "La imagen debe ser JPEG, PNG, WebP o GIF.";
  }
  if (file.size > MAX_IMAGEN_BYTES) {
    return `La imagen pesa ${(file.size / 1024 / 1024).toFixed(1)} MB; el máximo es ${MAX_IMAGEN_BYTES / 1024 / 1024} MB.`;
  }
  return null;
}

/** Extensión segura (jpg/png/webp/gif) derivada del tipo MIME. */
export function extensionDeTipo(tipo: string): string {
  return EXTENSIONES[tipo] ?? "jpg";
}
