"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Aviso, Boton, Campo } from "@/app/components/ui";
import { supabase } from "@/lib/supabase";
import { formatoPrecio } from "@/lib/planes";
import type { PlanBD } from "@/lib/tipos-db";

export default function RegistroPage() {
  const [f, setF] = useState({
    nombre_liga: "",
    slug_deseado: "",
    ciudad: "",
    contacto_nombre: "",
    contacto_correo: "",
    contacto_telefono: "",
    mensaje: "",
    sitio_web: "",
  });
  const [planes, setPlanes] = useState<PlanBD[]>([]);
  const [plan, setPlan] = useState("free_trial");
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState("");
  const [enviado, setEnviado] = useState(false);

  useEffect(() => {
    supabase
      .from("planes")
      .select("*")
      .order("orden", { ascending: true })
      .then(({ data }) => setPlanes((data ?? []) as PlanBD[]));
  }, []);

  const cambiar = (campo: keyof typeof f) =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      setF((a) => ({ ...a, [campo]: e.target.value }));

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setEnviando(true);
    try {
      const respuesta = await fetch("/api/solicitudes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...f, plan_deseado: plan }),
      });
      const datos = await respuesta.json().catch(() => ({}));
      if (!respuesta.ok) return setError(datos.error ?? "No se pudo enviar la solicitud.");
      setEnviado(true);
    } catch {
      setError("No se pudo enviar la solicitud. Revisa tu conexión e inténtalo de nuevo.");
    } finally {
      setEnviando(false);
    }
  }

  return (
    <main className="min-h-screen bg-gradient-to-br from-slate-950 via-slate-900 to-orange-950 px-4 py-12">
      <div className="mx-auto max-w-2xl">
        <div className="text-center text-white">
          {/* eslint-disable-next-line @next/next/no-img-element -- logo SVG estático */}
          <img src="/logos/5pro-sport.svg" alt="" className="mx-auto h-12 w-12" />
          <h1 className="mt-3 text-4xl font-black">5Pro Sport</h1>
          <p className="mt-3 text-lg text-slate-300">
            Estadísticas, calendario, planilla en vivo y diseños para redes sociales
            para tu liga de baloncesto.
          </p>
        </div>

        <div className="mt-8 rounded-2xl border border-linea bg-superficie p-6 md:p-8">
          {enviado ? (
            <div className="py-8 text-center">
              <p className="text-5xl" aria-hidden="true">✅</p>
              <h2 className="mt-3 text-2xl font-black text-tinta">¡Solicitud recibida!</h2>
              <p className="mt-2 text-tenue">
                Revisaremos los datos de tu liga y te escribiremos a <strong>{f.contacto_correo}</strong>.
              </p>
              <Link href="/ligas" className="mt-6 inline-block font-bold text-orange-700 underline">
                Ver las ligas en 5Pro Sport
              </Link>
            </div>
          ) : (
            <form onSubmit={enviar} className="space-y-4">
              <h2 className="text-2xl font-black text-tinta">Solicita la cuenta de tu liga</h2>

              <Campo etiqueta="Nombre de la liga *" value={f.nombre_liga} onChange={cambiar("nombre_liga")} required maxLength={120} />
              <div className="grid gap-4 md:grid-cols-2">
                <Campo
                  etiqueta="Dirección deseada"
                  ayuda="Tu liga quedaría en …/mi-liga"
                  value={f.slug_deseado}
                  onChange={(e) => setF((a) => ({ ...a, slug_deseado: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "") }))}
                  maxLength={40}
                  placeholder="mi-liga"
                />
                <Campo etiqueta="Ciudad" value={f.ciudad} onChange={cambiar("ciudad")} maxLength={80} />
                <Campo etiqueta="Tu nombre *" value={f.contacto_nombre} onChange={cambiar("contacto_nombre")} required maxLength={120} />
                <Campo etiqueta="Tu correo *" type="email" value={f.contacto_correo} onChange={cambiar("contacto_correo")} required />
                <Campo etiqueta="Teléfono / WhatsApp" value={f.contacto_telefono} onChange={cambiar("contacto_telefono")} maxLength={30} />
              </div>
              <Campo
                como="textarea"
                etiqueta="Cuéntanos de tu liga (equipos, temporada…)"
                rows={4}
                value={f.mensaje}
                onChange={cambiar("mensaje")}
                maxLength={1000}
              />

              {planes.length > 0 && (
                <fieldset>
                  <legend className="mb-2 text-sm font-bold text-tinta">Plan</legend>
                  <div className="grid gap-3 sm:grid-cols-2">
                    {planes.map((p) => (
                      <label
                        key={p.codigo}
                        className={`flex min-h-11 cursor-pointer flex-col rounded-xl border p-3 ${
                          plan === p.codigo ? "border-orange-700 bg-orange-50 ring-2 ring-orange-700" : "border-linea"
                        }`}
                      >
                        <input
                          type="radio"
                          name="plan_deseado"
                          value={p.codigo}
                          checked={plan === p.codigo}
                          onChange={() => setPlan(p.codigo)}
                          className="sr-only"
                        />
                        <span className="font-extrabold text-tinta">{p.nombre}</span>
                        <span className="text-sm text-tenue">
                          {p.precio_mensual_dop > 0
                            ? `${formatoPrecio(p.precio_mensual_dop)} / mes`
                            : `${p.dias_prueba ?? 30} días gratis`}
                        </span>
                      </label>
                    ))}
                  </div>
                </fieldset>
              )}

              {/* Campo trampa para robots: oculto para las personas. */}
              <input
                type="text"
                name="sitio_web"
                tabIndex={-1}
                autoComplete="off"
                aria-hidden="true"
                className="absolute -left-[9999px] h-0 w-0 opacity-0"
                value={f.sitio_web}
                onChange={cambiar("sitio_web")}
              />

              {error && <Aviso tipo="error">{error}</Aviso>}

              <Boton
                type="submit"
                tamano="lg"
                cargando={enviando}
                textoCargando="Enviando…"
                className="w-full bg-orange-700! text-white! hover:bg-orange-800!"
              >
                Enviar solicitud
              </Boton>
              <p className="text-center text-sm text-tenue">
                Gratis durante el lanzamiento ·{" "}
                <Link href="/conoce" className="font-bold text-orange-700 underline">¿Qué incluye?</Link>
              </p>
              <p className="text-center text-xs text-tenue">
                Al enviar la solicitud aceptas los{" "}
                <Link href="/terminos" className="underline">Términos de uso</Link> y la{" "}
                <Link href="/privacidad" className="underline">Política de privacidad</Link>.
              </p>
            </form>
          )}
        </div>
      </div>
    </main>
  );
}
