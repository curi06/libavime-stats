import { cookies, headers } from "next/headers";
import { COOKIE_APP, esCookieApp, esUserAgentApp } from "./app-comun";

/** ¿La solicitud viene de la app (User-Agent) o de la cookie de prueba qp_app=1? */
export async function esModoAppServidor(): Promise<boolean> {
  const [h, c] = await Promise.all([headers(), cookies()]);
  return esUserAgentApp(h.get("user-agent")) || esCookieApp(c.get(COOKIE_APP)?.value);
}
