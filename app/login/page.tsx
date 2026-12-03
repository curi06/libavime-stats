"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { Aviso, Boton, Campo } from "@/app/components/ui";

export default function LoginPage() {
  const router = useRouter();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [mensaje, setMensaje] = useState("");
  const [cargando, setCargando] = useState(false);

  async function iniciarSesion(e: React.FormEvent) {
    e.preventDefault();
    setMensaje("");
    setCargando(true);

    try {
      const respuesta = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });

      const resultado = await respuesta.json();

      if (!respuesta.ok) {
        setMensaje(resultado.error ?? "Correo o contraseña incorrectos.");
        return;
      }

      await supabase.auth.signInWithPassword({ email, password });

      // Si la persona llegó a una sección protegida, regresarla a esa ruta
      // después de iniciar sesión. Solo se permiten rutas locales.
      const destinoSolicitado = new URLSearchParams(window.location.search).get("next");
      const destinoSeguro =
        destinoSolicitado &&
        destinoSolicitado.startsWith("/") &&
        !destinoSolicitado.startsWith("//") &&
        !destinoSolicitado.includes("\\")
          ? destinoSolicitado
          : "/cuenta"; // lleva a la liga de la persona (o le deja elegir)

      router.push(destinoSeguro);
      router.refresh();
    } catch {
      setMensaje("No se pudo iniciar sesión. Inténtalo nuevamente.");
    } finally {
      setCargando(false);
    }
  }

  async function recuperarContrasena() {
    if (!email) {
      setMensaje(
        "Escribe primero tu correo electrónico para enviarte el enlace de recuperación."
      );
      return;
    }

    setMensaje("");
    setCargando(true);

    const { error } = await supabase.auth.resetPasswordForEmail(
      email,
      {
        redirectTo: `${window.location.origin}/reset-password`,
      }
    );

    setCargando(false);

    if (error) {
      setMensaje(
        `Error al enviar el correo de recuperación: ${error.message}`
      );
      return;
    }

    setMensaje(
      "Te enviamos un correo con el enlace para restablecer tu contraseña. Revisa también la carpeta de spam."
    );
  }

  const esExito = mensaje.startsWith("Te enviamos");

  return (
    <main className="min-h-screen bg-fondo flex items-center justify-center p-4">
      <div className="bg-superficie border border-linea rounded-2xl p-6 md:p-8 w-full max-w-md">
        <h1 className="text-2xl md:text-3xl font-extrabold text-tinta mb-1">
          <span aria-hidden="true">🔐 </span>Iniciar sesión
        </h1>
        <p className="text-tenue mb-6">Quinteto Pro</p>

        <form onSubmit={iniciarSesion} className="space-y-4">
          <Campo
            etiqueta="Correo electrónico"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />

          <Campo
            etiqueta="Contraseña"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />

          <Boton type="submit" cargando={cargando} textoCargando="Procesando..." className="w-full">
            Iniciar Sesión
          </Boton>
        </form>

        <Boton
          variante="fantasma"
          onClick={recuperarContrasena}
          disabled={cargando}
          className="w-full mt-4"
        >
          ¿Olvidaste tu contraseña?
        </Boton>

        {mensaje && (
          <div className="mt-4">
            <Aviso tipo={esExito ? "exito" : "error"}>{mensaje}</Aviso>
          </div>
        )}
      </div>
    </main>
  );
}
