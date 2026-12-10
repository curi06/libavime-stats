import { createBrowserClient } from "@supabase/ssr";
import { dominioCookie } from "./dominio";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;

const domain = dominioCookie();

export const supabase = createBrowserClient(
  supabaseUrl,
  supabaseAnonKey,
  // Con subdominios, la sesión se comparte entre ellos.
  domain ? { cookieOptions: { domain } } : undefined
);
