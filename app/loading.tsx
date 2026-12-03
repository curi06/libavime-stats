export default function Loading() {
  return (
    <div role="status" aria-live="polite" className="flex min-h-[60vh] flex-1 flex-col items-center justify-center gap-3 bg-fondo p-4">
      <div aria-hidden="true" className="h-10 w-10 animate-spin rounded-full border-4 border-linea border-t-liga motion-reduce:animate-none" />
      <p className="font-semibold text-tenue">Cargando…</p>
    </div>
  );
}
