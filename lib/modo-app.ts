// Modo app: la app nativa (Capacitor) añade "QuintetoProApp" al User-Agent.
// Para probar sin la app sirve la cookie qp_app=1 (se fija con /app?modo=app).
// Seguro para el cliente; el helper de servidor está en modo-app-servidor.ts.
"use client";
import { useSyncExternalStore } from "react";
import { dominioCookie } from "./dominio";
import { COOKIE_APP, esUserAgentApp } from "./app-comun";

export { MARCA_APP, COOKIE_APP, esUserAgentApp, esCookieApp } from "./app-comun";

const suscribir = () => () => {};
const leerCliente = () =>
  esUserAgentApp(navigator.userAgent) || /(?:^|;\s*)qp_app=1(?:;|$)/.test(document.cookie);

/** Verdadero dentro de la app. En el servidor y en la hidratación es false; luego se corrige. */
export function useModoApp(): boolean {
  return useSyncExternalStore(suscribir, leerCliente, () => false);
}

/** Fija la cookie de prueba qp_app=1 por 1 año (solo cliente). */
export function fijarModoApp() {
  const dominio = dominioCookie();
  document.cookie =
    `${COOKIE_APP}=1; path=/; max-age=${60 * 60 * 24 * 365}; SameSite=Lax` +
    (dominio ? `; domain=${dominio}` : "") +
    (location.protocol === "https:" ? "; Secure" : "");
}
