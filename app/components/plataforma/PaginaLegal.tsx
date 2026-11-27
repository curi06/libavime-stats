import Link from "next/link";

/** Marco común de Términos y Privacidad. */
export default function PaginaLegal({
  titulo,
  actualizado,
  children,
}: {
  titulo: string;
  actualizado: string;
  children: React.ReactNode;
}) {
  return (
    <main className="min-h-screen bg-slate-100 px-4 py-10">
      <article className="mx-auto max-w-3xl rounded-3xl bg-white p-6 shadow md:p-10">
        <Link href="/quinteto" className="text-sm font-bold text-orange-600">
          ← Quinteto Pro
        </Link>
        <h1 className="mt-3 text-3xl font-black text-slate-900 md:text-4xl">{titulo}</h1>
        <p className="mt-1 text-sm text-slate-500">Última actualización: {actualizado}</p>
        <div className="mt-8 space-y-6 leading-relaxed text-slate-700 [&_h2]:mt-8 [&_h2]:text-xl [&_h2]:font-black [&_h2]:text-slate-900 [&_li]:ml-5 [&_li]:list-disc [&_ul]:space-y-1">
          {children}
        </div>
        <p className="mt-10 border-t pt-6 text-sm text-slate-500">
          <Link href="/terminos" className="underline">Términos de uso</Link> ·{" "}
          <Link href="/privacidad" className="underline">Política de privacidad</Link> ·{" "}
          <a href={`mailto:${CORREO_CONTACTO}`} className="underline">{CORREO_CONTACTO}</a>
        </p>
      </article>
    </main>
  );
}

export const CORREO_CONTACTO = "quintetoprord@gmail.com";
export const RESPONSABLE = "Emmi De La Cruz";
