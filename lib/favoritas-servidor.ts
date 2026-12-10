import { cookies } from "next/headers";
import { COOKIE_FAVORITAS, COOKIE_ULTIMA, esSlugValido, parsearFavoritas } from "./app-comun";

export async function favoritasServidor(): Promise<string[]> {
  return parsearFavoritas((await cookies()).get(COOKIE_FAVORITAS)?.value);
}

export async function ultimaLigaServidor(): Promise<string | null> {
  const v = (await cookies()).get(COOKIE_ULTIMA)?.value;
  const slug = v ? decodeURIComponent(v) : "";
  return esSlugValido(slug) ? slug : null;
}
