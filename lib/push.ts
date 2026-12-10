import { createSign } from "node:crypto";

/**
 * Envío de notificaciones por Firebase Cloud Messaging (HTTP v1), sin
 * dependencias. Solo servidor. Nunca se registran tokens ni la llave privada.
 */

type Cuenta = { project_id: string; client_email: string; private_key: string };

const ALCANCE = "https://www.googleapis.com/auth/firebase.messaging";
const URL_TOKEN = "https://oauth2.googleapis.com/token";
const CONCURRENCIA = 10;
const TIMEOUT_MS = 10_000;

let cuentaCache: Cuenta | null | undefined;
let accesoCache: { token: string; expira: number } | null = null;

function leerCuenta(): Cuenta | null {
  if (cuentaCache !== undefined) return cuentaCache;
  cuentaCache = null;
  const crudo = process.env.FIREBASE_CUENTA_SERVICIO?.trim();
  if (!crudo) return cuentaCache;
  try {
    const json = JSON.parse(Buffer.from(crudo, "base64").toString("utf8")) as Partial<Cuenta>;
    if (json.project_id && json.client_email && json.private_key) {
      cuentaCache = {
        project_id: json.project_id,
        client_email: json.client_email,
        private_key: json.private_key,
      };
    }
  } catch {
    console.error("FIREBASE_CUENTA_SERVICIO no es un JSON válido en base64.");
  }
  return cuentaCache;
}

export function pushConfigurado(): boolean {
  return leerCuenta() !== null;
}

const b64url = (v: Buffer | string) => Buffer.from(v).toString("base64url");

async function tokenDeAcceso(cuenta: Cuenta): Promise<string> {
  const ahora = Math.floor(Date.now() / 1000);
  if (accesoCache && accesoCache.expira - 300 > ahora) return accesoCache.token;

  const cabecera = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const carga = b64url(
    JSON.stringify({
      iss: cuenta.client_email,
      scope: ALCANCE,
      aud: URL_TOKEN,
      iat: ahora,
      exp: ahora + 3600,
    })
  );
  const firma = createSign("RSA-SHA256").update(`${cabecera}.${carga}`).sign(cuenta.private_key);
  const jwt = `${cabecera}.${carga}.${b64url(firma)}`;

  const respuesta = await fetch(URL_TOKEN, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: jwt,
    }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!respuesta.ok) throw new Error(`Google rechazó la credencial de Firebase (${respuesta.status}).`);
  const datos = (await respuesta.json()) as { access_token?: string; expires_in?: number };
  if (!datos.access_token) throw new Error("Google no devolvió un token de acceso.");
  accesoCache = { token: datos.access_token, expira: ahora + (datos.expires_in ?? 3600) };
  return datos.access_token;
}

export type ResultadoPush = { enviados: number; fallidos: number; invalidos: string[] };

type ErrorFcm = { error?: { status?: string; message?: string; details?: { errorCode?: string }[] } };

async function enviarUno(
  cuenta: Cuenta,
  acceso: string,
  token: string,
  aviso: { titulo: string; cuerpo: string; url: string }
): Promise<"ok" | "invalido" | "error"> {
  try {
    const respuesta = await fetch(`https://fcm.googleapis.com/v1/projects/${cuenta.project_id}/messages:send`, {
      method: "POST",
      headers: { Authorization: `Bearer ${acceso}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        message: {
          token,
          notification: { title: aviso.titulo, body: aviso.cuerpo },
          data: { url: aviso.url },
          apns: { payload: { aps: { sound: "default" } } },
          android: { priority: "HIGH" },
        },
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (respuesta.ok) return "ok";
    const datos = (await respuesta.json().catch(() => ({}))) as ErrorFcm;
    const codigos = (datos.error?.details ?? []).map((d) => d.errorCode);
    if (
      respuesta.status === 404 ||
      datos.error?.status === "NOT_FOUND" ||
      codigos.includes("UNREGISTERED") ||
      (datos.error?.status === "INVALID_ARGUMENT" && /token/i.test(datos.error.message ?? ""))
    ) {
      return "invalido";
    }
    console.error(`FCM respondió ${respuesta.status} ${datos.error?.status ?? ""}`.trim());
    return "error";
  } catch {
    return "error";
  }
}

/** Envía el aviso a cada token (concurrencia limitada). Devuelve los tokens que ya no sirven. */
export async function enviarATokens(
  tokens: string[],
  aviso: { titulo: string; cuerpo: string; url: string }
): Promise<ResultadoPush> {
  const cuenta = leerCuenta();
  if (!cuenta) throw new Error("Las notificaciones no están configuradas en el servidor.");
  const resultado: ResultadoPush = { enviados: 0, fallidos: 0, invalidos: [] };
  if (tokens.length === 0) return resultado;

  const acceso = await tokenDeAcceso(cuenta);
  let siguiente = 0;
  const trabajador = async () => {
    while (siguiente < tokens.length) {
      const token = tokens[siguiente++];
      const r = await enviarUno(cuenta, acceso, token, aviso);
      if (r === "ok") resultado.enviados++;
      else {
        resultado.fallidos++;
        if (r === "invalido") resultado.invalidos.push(token);
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(CONCURRENCIA, tokens.length) }, trabajador));
  return resultado;
}
