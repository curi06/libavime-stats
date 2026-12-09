"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useLiga } from "@/app/components/LigaContext";
import { useRol } from "@/app/components/admin/RolContext";
import { rutaLiga } from "@/lib/liga";
import { puedeVer } from "@/lib/tesoreria";

const SECCIONES = [
  { href: "/admin/tesoreria", texto: "Resumen", area: null },
  { href: "/admin/tesoreria/cuentas", texto: "Cuentas", area: "finanzas" as const },
  { href: "/admin/tesoreria/categorias", texto: "Categorías", area: "finanzas" as const },
  { href: "/admin/tesoreria/cuotas", texto: "Cuotas", area: "finanzas" as const },
  { href: "/admin/tesoreria/pagos", texto: "Pagos", area: "finanzas" as const },
  { href: "/admin/tesoreria/ingresos", texto: "Ingresos", area: "finanzas" as const },
  { href: "/admin/tesoreria/egresos", texto: "Egresos", area: "finanzas" as const },
  { href: "/admin/tesoreria/integrantes", texto: "Integrantes", area: "operacion" as const },
  { href: "/admin/tesoreria/actividades", texto: "Actividades", area: "operacion" as const },
  { href: "/admin/tesoreria/asistencias", texto: "Asistencias", area: "operacion" as const },
  { href: "/admin/tesoreria/reportes", texto: "Reportes", area: "finanzas" as const },
];

/** Pestañas de la tesorería: solo las secciones que el rol puede ver. */
export default function NavTesoreria() {
  const { liga, ruta } = useLiga();
  const { rolTesoreria } = useRol();
  const pathname = (usePathname() ?? "").replace(/\/$/, "");

  const visibles = SECCIONES.filter((s) => !s.area || puedeVer(rolTesoreria, s.area));
  if (visibles.length < 2) return null;

  return (
    <nav aria-label="Secciones de la tesorería" className="mb-6 overflow-x-auto">
      <ul className="flex min-w-max gap-1 border-b border-linea">
        {visibles.map((s) => {
          const activa = pathname === rutaLiga(liga.slug, s.href);
          return (
            <li key={s.href}>
              <Link
                href={ruta(s.href)}
                aria-current={activa ? "page" : undefined}
                className={`inline-flex min-h-11 items-center border-b-4 px-4 text-sm font-bold transition ${
                  activa ? "border-liga text-tinta" : "border-transparent text-tenue hover:text-tinta"
                }`}
              >
                {s.texto}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
