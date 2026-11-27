import { permanentRedirect } from "next/navigation";
import { rutaLiga } from "@/lib/liga";

// El box score vive en /resultados/[id]; esta dirección se conserva por si
// alguien la guardó y lleva a la misma página.
export default async function PartidoPage({ params }: { params: Promise<{ liga: string; id: string }> }) {
  const { liga, id } = await params;
  permanentRedirect(rutaLiga(liga, `/resultados/${encodeURIComponent(id)}`));
}
