import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { dominioCookie } from "./dominio";

export async function crearSupabaseServidor() {
  const cookieStore = await cookies();
  const domain = dominioCookie();

  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      // Con subdominios, la sesión se comparte entre ellos.
      ...(domain ? { cookieOptions: { domain } } : {}),
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) => {
              cookieStore.set(name, value, options);
            });
          } catch {
            // Las cookies no se pueden modificar en algunos contextos de lectura.
          }
        },
      },
    }
  );
}
