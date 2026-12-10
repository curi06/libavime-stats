"use client";

import { useCallback, useEffect, useState } from "react";
import { useLiga } from "@/app/components/LigaContext";
import { SoloLectura, useRol } from "@/app/components/admin/RolContext";
import { Aviso, Boton, Campo, TituloPagina } from "@/app/components/ui";

type AvisoApp = {
  id: number;
  tipo: string;
  titulo: string;
  estado: string;
  destinatarios: number | null;
  enviados: number | null;
  creado_en: string;
};

const TIPOS: Record<string, string> = {
  resultado: "Resultado",
  inicio: "Empieza",
  recordatorio_partido: "Recordatorio",
  recordatorio_actividad: "Recordatorio",
  actividad_nueva: "Actividad",
  manual: "Manual",
};

const ESTADOS: Record<string, string> = {
  pendiente: "En espera",
  enviando: "Enviando",
  enviado: "Enviado",
  fallido: "No se pudo enviar",
  sin_destinatarios: "Sin destinatarios",
};

function fechaHora(iso: string) {
  const f = new Date(iso);
  return f.toLocaleString("es-DO", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "America/Santo_Domingo",
  });
}

export default function AvisosAppPage() {
  const { liga } = useLiga();
  const { esAdministrador } = useRol();
  const [avisos, setAvisos] = useState<AvisoApp[]>([]);
  const [seguidores, setSeguidores] = useState<number | null>(null);
  const [cargando, setCargando] = useState(true);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState("");
  const [mensaje, setMensaje] = useState("");
  const [titulo, setTitulo] = useState("");
  const [cuerpo, setCuerpo] = useState("");

  const api = `/api/app/avisos?liga=${liga.slug}`;

  const cargar = useCallback(async () => {
    const respuesta = await fetch(api, { cache: "no-store" });
    const datos = await respuesta.json().catch(() => ({}));
    if (!respuesta.ok) setError(datos.error ?? "No se pudieron cargar los avisos.");
    else {
      setAvisos(datos.avisos ?? []);
      setSeguidores(datos.seguidores ?? 0);
    }
    setCargando(false);
  }, [api]);

  useEffect(() => {
    if (!esAdministrador) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- carga inicial desde la API
    void cargar();
  }, [cargar, esAdministrador]);

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setMensaje("");
    setEnviando(true);
    const respuesta = await fetch("/api/app/avisos", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ liga: liga.slug, titulo, cuerpo }),
    });
    const datos = await respuesta.json().catch(() => ({}));
    setEnviando(false);
    if (!respuesta.ok) {
      setError(datos.error ?? "No se pudo enviar el aviso.");
      return;
    }
    setMensaje("Aviso enviado. En unos segundos aparecerá en el historial.");
    setTitulo("");
    setCuerpo("");
    await cargar();
    setTimeout(() => void cargar(), 5000);
  }

  if (!esAdministrador) {
    return (
      <>
        <TituloPagina>Avisos de la app</TituloPagina>
        <SoloLectura />
      </>
    );
  }

  return (
    <>
      <TituloPagina subtitulo="Envía un mensaje a quienes siguen la liga en la app móvil.">Avisos de la app</TituloPagina>

      <form onSubmit={(e) => void enviar(e)} className="flex max-w-2xl flex-col gap-4 rounded-xl border border-linea bg-superficie p-4">
        <Campo
          etiqueta="Título"
          value={titulo}
          onChange={(e) => setTitulo(e.target.value)}
          maxLength={80}
          required
          ayuda={`${titulo.length}/80 caracteres`}
        />
        <Campo
          etiqueta="Mensaje"
          como="textarea"
          rows={4}
          value={cuerpo}
          onChange={(e) => setCuerpo(e.target.value)}
          maxLength={240}
          required
          ayuda={`${cuerpo.length}/240 caracteres`}
        />
        <p className="text-sm text-tenue">
          {seguidores === null
            ? "Calculando cuántas personas siguen la liga…"
            : seguidores === 0
              ? "Todavía nadie sigue la liga en la app: el aviso quedará en el historial."
              : seguidores === 1
                ? "Lo recibe la persona que sigue la liga en la app."
                : `Lo reciben las ${seguidores} personas que siguen la liga en la app.`}{" "}
          Puedes enviar un máximo de 3 avisos por día.
        </p>
        <div>
          <Boton type="submit" cargando={enviando} textoCargando="Enviando…" disabled={!titulo.trim() || !cuerpo.trim()}>
            Enviar aviso
          </Boton>
        </div>
      </form>

      {error && <div className="mt-4"><Aviso tipo="error">{error}</Aviso></div>}
      {mensaje && <div className="mt-4"><Aviso tipo="exito">{mensaje}</Aviso></div>}

      <h2 className="mb-3 mt-8 text-xl font-extrabold text-tinta">Historial</h2>
      {cargando ? (
        <p className="text-tenue">Cargando…</p>
      ) : avisos.length === 0 ? (
        <p className="text-tenue">Aún no se ha enviado ningún aviso.</p>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-linea bg-superficie">
          <table className="w-full text-left text-sm">
            <caption className="sr-only">Últimos 30 avisos de la liga</caption>
            <thead>
              <tr className="border-b border-linea text-tenue">
                <th scope="col" className="p-3">Fecha</th>
                <th scope="col" className="p-3">Tipo</th>
                <th scope="col" className="p-3">Título</th>
                <th scope="col" className="p-3">Estado</th>
                <th scope="col" className="p-3">Enviados</th>
              </tr>
            </thead>
            <tbody>
              {avisos.map((a) => (
                <tr key={a.id} className="border-b border-linea last:border-0">
                  <td className="whitespace-nowrap p-3">{fechaHora(a.creado_en)}</td>
                  <td className="p-3">{TIPOS[a.tipo] ?? a.tipo}</td>
                  <td className="p-3 font-bold text-tinta">{a.titulo}</td>
                  <td className="p-3">{ESTADOS[a.estado] ?? a.estado}</td>
                  <td className="p-3">{a.enviados ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
