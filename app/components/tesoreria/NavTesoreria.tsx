"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useLiga } from "@/app/components/LigaContext";
import { useRol } from "@/app/components/admin/RolContext";
import { rutaLiga } from "@/lib/liga";
import { puedeVer } from "@/lib/tesoreria";

const SECCIONES = [
  { href: "/admin/tesoreria", texto: "Resumen", finanzas: false },
  { href: "/admin/tesoreria/cuentas", texto: "Cuentas", finanzas: true },
  { href: "/admin/tesoreria/categorias", texto: "Categorías", finanzas: true },
  { href: "/admin/tesoreria/cuotas", texto: "Cuotas", finanzas: true },
  { href: "/admin/tesoreria/pagos", texto: "Pagos", finanzas: true },
  { href: "/admin/tesoreria/ingresos", texto: "Ingresos", finanzas: true },
  { href: "/admin/tesoreria/egresos", texto: "Egresos", finanzas: true },
];

/** Pestañas de la tesorería: solo las secciones que el rol puede ver. */
export default function NavTesoreria() {
  const { liga, ruta } = useLiga();
  const { rolTesoreria } = useRol();
  const pathname = (usePathname() ?? "").replace(/\/$/, "");
  const verFinanzas = puedeVer(rolTesoreria, "finanzas");

  const visibles = SECCIONES.filter((s) => !s.finanzas || verFinanzas);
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
