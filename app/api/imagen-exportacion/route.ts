import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BYTES = 15 * 1024 * 1024;

// Se excluye SVG a propósito: puede contener scripts que se ejecutarían en el
// origen del sitio al servirse desde este proxy. Solo se admiten rasters.
const TIPOS_PERMITIDOS = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
]);

function empiezaCon(datos: Uint8Array, firma: number[], desde = 0) {
  return (
    datos.length >= desde + firma.length &&
    firma.every((b, i) => datos[desde + i] === b)
  );
}

// Valida los magic bytes contra el tipo ya normalizado.
function firmaCoincide(tipo: string, d: Uint8Array) {
  const texto = (s: string) => Array.from(s, (c) => c.charCodeAt(0));
  switch (tipo) {
    case "image/jpeg":
      return empiezaCon(d, [0xff, 0xd8, 0xff]);
    case "image/png":
      return empiezaCon(d, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    case "image/gif":
      return empiezaCon(d, texto("GIF87a")) || empiezaCon(d, texto("GIF89a"));
    case "image/webp":
      return empiezaCon(d, texto("RIFF")) && empiezaCon(d, texto("WEBP"), 8);
    default:
      return false;
  }
}

// Proxy limitado a imágenes públicas del Storage del proyecto. Esto evita que
// Safari móvil dependa de CORS al incrustar fotografías en un canvas.
export async function GET(request: NextRequest) {
  try {
    const origenConfig = process.env.NEXT_PUBLIC_SUPABASE_URL;
    if (!origenConfig) {
      return NextResponse.json(
        { error: "No está configurada la URL de Supabase." },
        { status: 500 }
      );
    }

    const fuente = request.nextUrl.searchParams.get("src");
    if (!fuente) {
      return NextResponse.json(
        { error: "Falta la dirección de la imagen." },
        { status: 400 }
      );
    }

    const destino = new URL(fuente);
    const origenPermitido = new URL(origenConfig).origin;
    const rutaPublica =
      destino.pathname.startsWith("/storage/v1/object/public/") ||
      destino.pathname.startsWith("/storage/v1/render/image/public/");

    if (
      destino.protocol !== "https:" ||
      destino.origin !== origenPermitido ||
      !rutaPublica
    ) {
      return NextResponse.json(
        { error: "La imagen solicitada no pertenece al Storage público autorizado." },
        { status: 403 }
      );
    }

    const respuesta = await fetch(destino, {
      cache: "no-store",
      redirect: "error",
    });

    if (!respuesta.ok) {
      return NextResponse.json(
        { error: `No se pudo obtener la imagen (HTTP ${respuesta.status}).` },
        { status: respuesta.status }
      );
    }

    // Se normaliza el tipo: sin parámetros (tras ";"), sin espacios y en minúsculas.
    // "image/jpg" (no estándar) NO se acepta: se rechaza como cualquier otro tipo.
    const tipo = (respuesta.headers.get("content-type") || "")
      .split(";")[0]
      .trim()
      .toLowerCase();
    if (!TIPOS_PERMITIDOS.has(tipo)) {
      return NextResponse.json(
        { error: "El recurso solicitado no es una imagen permitida (JPEG, PNG, WebP o GIF)." },
        { status: 415 }
      );
    }

    const largoDeclarado = Number(respuesta.headers.get("content-length"));
    if (Number.isFinite(largoDeclarado) && largoDeclarado > MAX_BYTES) {
      return NextResponse.json(
        { error: "La imagen está vacía o supera el tamaño permitido." },
        { status: 413 }
      );
    }

    const bytes = await respuesta.arrayBuffer();
    if (bytes.byteLength === 0 || bytes.byteLength > MAX_BYTES) {
      return NextResponse.json(
        { error: "La imagen está vacía o supera el tamaño permitido." },
        { status: 413 }
      );
    }

    if (!firmaCoincide(tipo, new Uint8Array(bytes))) {
      return NextResponse.json(
        { error: "El contenido del archivo no coincide con un tipo de imagen permitido." },
        { status: 415 }
      );
    }

    return new NextResponse(bytes, {
      status: 200,
      headers: {
        // Tipo canónico de la lista permitida; nunca el header del upstream.
        "Content-Type": tipo,
        "Content-Length": String(bytes.byteLength),
        "Cache-Control": "private, max-age=300",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    console.error("Error preparando imagen para exportación:", error);
    return NextResponse.json(
      { error: "No se pudo preparar la imagen para exportarla." },
      { status: 500 }
    );
  }
}
