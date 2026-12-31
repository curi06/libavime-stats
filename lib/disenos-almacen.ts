import type { SupabaseClient } from "@supabase/supabase-js";

// Solo servidor: dónde vive el archivo de cada diseño (migración 029).
//   · Publicado → contenedor público.
//   · Borrador  → contenedor privado; se ve con un enlace firmado que caduca.
// La ruta (<liga_id>/<uuid>.jpg) es la misma en ambos, así que la `url` pública
// guardada en la tabla empieza a funcionar al publicar.

export const BUCKET_DISENOS = "libavime-disenos";
export const BUCKET_BORRADORES = "disenos-borradores";
/** Validez del enlace de un borrador: 1 hora. */
export const SEGUNDOS_ENLACE_BORRADOR = 60 * 60;

export const bucketDeDiseno = (publicado: boolean) => (publicado ? BUCKET_DISENOS : BUCKET_BORRADORES);

async function mover(supabase: SupabaseClient, archivo: string, desde: string, hasta: string) {
  const { error } = await supabase.storage.from(desde).move(archivo, archivo, { destinationBucket: hasta });
  return error;
}

/** Saca el archivo del contenedor privado. Devuelve false si no quedó en el público. */
export async function pasarAPublico(supabase: SupabaseClient, archivo: string): Promise<boolean> {
  const error = await mover(supabase, archivo, BUCKET_BORRADORES, BUCKET_DISENOS);
  if (!error) return true;
  // Un borrador anterior a la 029 (o un intento a medias) ya está en el público.
  const { data } = await supabase.storage.from(BUCKET_DISENOS).exists(archivo);
  if (!data) console.error("Error pasando el diseño al contenedor público:", error);
  return data === true;
}

/** Guarda el archivo en el contenedor privado. */
export async function pasarAPrivado(supabase: SupabaseClient, archivo: string): Promise<boolean> {
  const error = await mover(supabase, archivo, BUCKET_DISENOS, BUCKET_BORRADORES);
  if (error) console.error("Error pasando el diseño al contenedor privado:", error);
  return !error;
}

/** Enlaces firmados de los borradores, por ruta. Los anteriores a la 029 se pasan antes al privado. */
export async function enlacesDeBorradores(supabase: SupabaseClient, archivos: string[]): Promise<Map<string, string>> {
  const enlaces = new Map<string, string>();
  const firmar = async (rutas: string[]) => {
    if (rutas.length === 0) return;
    const { data, error } = await supabase.storage
      .from(BUCKET_BORRADORES)
      .createSignedUrls(rutas, SEGUNDOS_ENLACE_BORRADOR);
    if (error) throw error;
    for (const fila of data ?? []) {
      if (fila.path && fila.signedUrl && !fila.error) enlaces.set(fila.path, fila.signedUrl);
    }
  };

  await firmar(archivos);
  const movidos: string[] = [];
  for (const archivo of archivos) {
    if (!enlaces.has(archivo) && (await pasarAPrivado(supabase, archivo))) movidos.push(archivo);
  }
  if (movidos.length > 0) {
    // Si alguien publicó uno mientras tanto, su archivo vuelve al público.
    const { data, error } = await supabase
      .from("libavime_disenos")
      .select("archivo")
      .in("archivo", movidos)
      .eq("publicado", true);
    if (error) throw error;
    for (const { archivo } of data ?? []) await pasarAPublico(supabase, archivo);
  }
  await firmar(movidos);
  return enlaces;
}
