// Guarda o comparte un archivo generado en el navegador.
// En la app nativa (Capacitor, WKWebView) <a download> no funciona: se escribe el
// archivo en la caché y se abre la hoja de compartir de iOS. Los plugins se toman
// de window.Capacitor.Plugins (el sitio no instala paquetes de Capacitor).

type PluginFilesystem = {
  writeFile: (o: { path: string; data: string; directory: string; recursive?: boolean }) => Promise<{ uri: string }>;
};
type PluginShare = {
  share: (o: { title?: string; files?: string[]; dialogTitle?: string }) => Promise<unknown>;
};
type CapacitorGlobal = {
  isNativePlatform?: () => boolean;
  Plugins?: { Filesystem?: PluginFilesystem; Share?: PluginShare };
};

const capacitor = (): CapacitorGlobal | undefined =>
  typeof window === "undefined" ? undefined : (window as unknown as { Capacitor?: CapacitorGlobal }).Capacitor;

/** ¿Estamos dentro de la app nativa con los plugins necesarios? */
export function esNativo(): boolean {
  const c = capacitor();
  return !!c?.isNativePlatform?.() && !!c.Plugins?.Filesystem && !!c.Plugins?.Share;
}

async function aBlob(origen: Blob | string): Promise<Blob> {
  if (typeof origen !== "string") return origen;
  return (await fetch(origen)).blob();
}

function aBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const lector = new FileReader();
    lector.onload = () => {
      const r = typeof lector.result === "string" ? lector.result : "";
      resolve(r.slice(r.indexOf(",") + 1));
    };
    lector.onerror = () => reject(lector.error ?? new Error("No se pudo leer el archivo."));
    lector.readAsDataURL(blob);
  });
}

/**
 * Guarda `contenido` (Blob o data URL) con el nombre indicado.
 * `tipo` es el MIME (p. ej. "image/png", "application/pdf"); si falta se toma del Blob.
 */
export async function guardarArchivo(contenido: Blob | string, nombre: string, tipo?: string): Promise<void> {
  const blob = await aBlob(contenido);
  const c = capacitor();
  if (esNativo() && c?.Plugins?.Filesystem && c.Plugins.Share) {
    const nombreSeguro = nombre.replace(/[\\/:*?"<>|]+/g, "_");
    const { uri } = await c.Plugins.Filesystem.writeFile({
      path: nombreSeguro,
      data: await aBase64(blob),
      directory: "CACHE",
    });
    await c.Plugins.Share.share({ title: nombreSeguro, files: [uri] });
    return;
  }

  const tipado = tipo && blob.type !== tipo ? new Blob([blob], { type: tipo }) : blob;
  const url = URL.createObjectURL(tipado);
  const enlace = document.createElement("a");
  enlace.href = url;
  enlace.download = nombre;
  enlace.style.display = "none";
  document.body.appendChild(enlace);
  enlace.click();
  enlace.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
