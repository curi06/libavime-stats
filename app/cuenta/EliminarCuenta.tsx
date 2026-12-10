"use client";

import { useState } from "react";

export default function EliminarCuenta() {
  const [abierto, setAbierto] = useState(false);
  const [texto, setTexto] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [mensaje, setMensaje] = useState("");
  const [error, setError] = useState("");

  async function enviar() {
    setEnviando(true);
    setError("");
    try {
      const r = await fetch("/api/cuenta/eliminar", { method: "POST" });
      const datos = await r.json().catch(() => ({}));
      if (r.ok) setMensaje(datos.mensaje ?? "Recibimos tu solicitud.");
      else setError(datos.error ?? "No pudimos registrar tu solicitud.");
    } catch {
      setError("No pudimos registrar tu solicitud. Revisa tu conexión.");
    } finally {
      setEnviando(false);
    }
  }

  return (
    <section className="mt-10 rounded-2xl border border-linea bg-superficie p-5" aria-labelledby="eliminar-cuenta">
      <h2 id="eliminar-cuenta" className="text-lg font-extrabold text-tinta">Eliminar mi cuenta</h2>
      {mensaje ? (
        <p role="status" className="mt-2 text-sm font-bold text-tinta">{mensaje}</p>
      ) : !abierto ? (
        <>
          <p className="mt-2 text-sm text-tenue">
            Puedes pedir que eliminemos tu cuenta y tus datos personales.
          </p>
          <button
            type="button"
            onClick={() => setAbierto(true)}
            className="mt-3 inline-flex min-h-11 items-center font-bold text-error underline"
          >
            Quiero eliminar mi cuenta
          </button>
        </>
      ) : (
        <div className="mt-2">
          <p className="text-sm text-tenue">
            Se eliminarán tu cuenta y tus datos personales en un máximo de 7 días. Esta acción no se puede deshacer.
            Para confirmar, escribe <strong>ELIMINAR</strong>.
          </p>
          <label htmlFor="confirmar-eliminar" className="sr-only">Escribe ELIMINAR para confirmar</label>
          <input
            id="confirmar-eliminar"
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            autoComplete="off"
            autoCapitalize="characters"
            className="mt-3 min-h-11 w-full rounded-xl border border-linea bg-fondo px-4 text-tinta focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-700"
          />
          {error && <p role="alert" className="mt-2 text-sm font-bold text-error">{error}</p>}
          <div className="mt-3 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => void enviar()}
              disabled={texto.trim() !== "ELIMINAR" || enviando}
              className="inline-flex min-h-11 items-center rounded-xl bg-error px-5 font-bold text-white disabled:cursor-not-allowed disabled:opacity-50"
            >
              {enviando ? "Enviando…" : "Eliminar mi cuenta"}
            </button>
            <button
              type="button"
              onClick={() => { setAbierto(false); setTexto(""); setError(""); }}
              className="inline-flex min-h-11 items-center font-bold text-tenue underline"
            >
              Cancelar
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
