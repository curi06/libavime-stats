"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  BarChart3,
  CalendarDays,
  CalendarHeart,
  CalendarRange,
  CircleUserRound,
  ClipboardList,
  CreditCard,
  Globe,
  Landmark,
  LayoutDashboard,
  LogOut,
  Palette,
  Settings,
  Shield,
  BellRing,
  Users,
  UsersRound,
  type LucideIcon,
  Menu,
  X,
} from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useLiga } from "@/app/components/LigaContext";
import { Aviso } from "@/app/components/ui";
import { useRol } from "@/app/components/admin/RolContext";
import type { RolTesoreria } from "@/lib/tesoreria";
import { enlacePlataforma } from "@/lib/dominio";
import { useModoApp } from "@/lib/modo-app";
import { guardarFavoritas, guardarUltimaLiga, leerFavoritas } from "@/lib/favoritas";

type Enlace = { ruta: string; texto: string; icono: LucideIcon; destacado?: boolean; soloAdmin?: boolean; externo?: boolean; funcion?: string; tesoreria?: boolean };

const ENLACES: Enlace[] = [
  { ruta: "/admin", texto: "Inicio del panel", icono: LayoutDashboard },
  { ruta: "/admin/jugadores", texto: "Jugadores", icono: Users },
  { ruta: "/admin/equipos", texto: "Equipos", icono: Shield },
  { ruta: "/admin/partidos", texto: "Partidos", icono: CalendarDays },
  { ruta: "/admin/estadisticas", texto: "Estadísticas", icono: BarChart3, destacado: true },
  { ruta: "/admin/actividades", texto: "Actividades", icono: CalendarHeart },
  { ruta: "/planilla", texto: "Planilla en vivo", icono: ClipboardList },
  { ruta: "/admin/instagram", texto: "Editor de Instagram", icono: Palette, funcion: "instagram" },
  { ruta: "/admin/tesoreria", texto: "Tesorería", icono: Landmark, tesoreria: true },
  { ruta: "/admin/miembros", texto: "Miembros", icono: UsersRound, soloAdmin: true },
  { ruta: "/admin/avisos-app", texto: "Avisos de la app", icono: BellRing, soloAdmin: true },
  { ruta: "/admin/temporadas", texto: "Temporadas", icono: CalendarRange, soloAdmin: true },
  { ruta: "/admin/configuracion", texto: "Configuración de la liga", icono: Settings, soloAdmin: true },
  { ruta: "/admin/plan", texto: "Mi plan", icono: CreditCard, soloAdmin: true },
  { ruta: "/", texto: "Ver página pública", icono: Globe, externo: true },
];

const RUTAS_ENTRENADOR_MENU = ["/admin", "/admin/jugadores", "/admin/partidos", "/admin/estadisticas", "/"];
const RUTAS_ENTRENADOR_PANEL = ["/admin", "/admin/jugadores", "/admin/partidos", "/admin/estadisticas"];

/**
 * Navegación del panel de cada liga: barra lateral en computadora y, en el
 * celular, una barra superior con botón ☰ que abre el menú completo.
 */
export default function AdminSidebar({
  esAdministrador = false,
  rol = "",
  funciones = null,
  rolTesoreria = null,
}: {
  esAdministrador?: boolean;
  rol?: string;
  /** Funciones del plan de la liga (las trae el layout en el servidor); null = no se pudo saber. */
  funciones?: string[] | null;
  /** Rol en la tesorería; null = sin acceso (la entrada no aparece). */
  rolTesoreria?: RolTesoreria | null;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const { ruta, nombre, logo, liga } = useLiga();
  const [abierto, setAbierto] = useState(false);
  const botonMenu = useRef<HTMLButtonElement>(null);
  // En la app no hay pestañas ni botón "atrás" del navegador: la página pública se abre en la misma pantalla.
  const modoApp = useModoApp();

  // En la app, la liga del panel queda como favorita y como última abierta:
  // la próxima vez la app abre directo en ella.
  useEffect(() => {
    if (!modoApp) return;
    guardarUltimaLiga(liga.slug);
    const favoritas = leerFavoritas();
    if (!favoritas.includes(liga.slug)) guardarFavoritas([liga.slug, ...favoritas]);
  }, [modoApp, liga.slug]);

  // Cierra el menú del celular al cambiar de página.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- sincroniza con la navegación
    setAbierto(false);
  }, [pathname]);

  // Escape cierra el menú del celular y devuelve el foco al botón ☰.
  useEffect(() => {
    if (!abierto) return;
    const alPulsar = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setAbierto(false);
        botonMenu.current?.focus();
      }
    };
    document.addEventListener("keydown", alPulsar);
    return () => document.removeEventListener("keydown", alPulsar);
  }, [abierto]);

  async function cerrarSesion() {
    await fetch("/api/auth/logout", { method: "POST" });
    await supabase.auth.signOut();
    router.push(`/login?next=${encodeURIComponent(ruta("/admin"))}`);
    router.refresh();
  }

  // Si no se pudieron obtener las funciones del plan, no se oculta nada (las APIs igual exigen el plan).
  const esEntrenador = rol === "Entrenador";
  const visibles = (esEntrenador
    ? ENLACES.filter((e) => RUTAS_ENTRENADOR_MENU.includes(e.ruta)).map((e) =>
        e.ruta === "/admin/jugadores" ? { ...e, texto: "Mi equipo" } : e
      )
    : ENLACES.filter(
        (e) => (!e.soloAdmin || esAdministrador) && (!e.tesoreria || rolTesoreria !== null) && (!e.funcion || funciones === null || funciones.includes(e.funcion))
      ));
  const activo = (e: Enlace) => {
    if (e.externo) return false; // la página pública no es una sección del panel
    const destino = ruta(e.ruta).split("?")[0];
    return e.ruta === "/admin" ? pathname === destino : pathname.startsWith(destino);
  };

  const lista = (
    <nav aria-label="Panel de administración" className="flex flex-col gap-2">
      {visibles.map((e) => (
        <Link
          key={e.ruta}
          href={ruta(e.ruta)}
          target={e.externo && !modoApp ? "_blank" : undefined}
          className={`rounded-xl p-3 transition ${
            activo(e) ? "bg-superficie font-black text-tinta" : e.destacado ? "bg-green-700 font-bold text-white hover:bg-green-800" : "hover:bg-black/15"
          }`}
        >
          <span className="flex items-center gap-3">
            <e.icono size={18} aria-hidden="true" className="shrink-0" />
            {e.texto}
          </span>
        </Link>
      ))}
      <Link href={enlacePlataforma("/cuenta?ver=1")} className="mt-4 rounded-xl p-3 hover:bg-black/15">
        <span className="flex items-center gap-3">
          <CircleUserRound size={18} aria-hidden="true" className="shrink-0" />
          Mi cuenta · cambiar de liga
        </span>
      </Link>
      <button
        type="button"
        onClick={() => void cerrarSesion()}
        className="rounded-xl border border-current/40 p-3 text-left font-bold hover:bg-black/15"
      >
        <span className="flex items-center gap-3">
          <LogOut size={18} aria-hidden="true" className="shrink-0" />
          Cerrar sesión
        </span>
      </button>
    </nav>
  );

  return (
    <>
      {/* Computadora: barra lateral */}
      <aside className="hidden w-64 shrink-0 bg-liga px-6 pb-6 pt-10 text-liga-texto md:block md:min-h-screen">
        <p className="mb-8 flex items-center gap-3 text-2xl font-black">
          {/* eslint-disable-next-line @next/next/no-img-element -- logo de la liga */}
          <img src={logo} alt="" className="h-10 w-10 object-contain" />
          {nombre}
        </p>
        {lista}
      </aside>

      {/* Celular: barra superior fija + menú desplegable */}
      <div className="md:hidden">
        <header className="fixed inset-x-0 top-0 z-40 flex h-16 items-center justify-between bg-liga px-4 text-liga-texto shadow-lg">
          <Link href={ruta("/admin")} className="flex items-center gap-2 font-black">
            {/* eslint-disable-next-line @next/next/no-img-element -- logo de la liga */}
            <img src={logo} alt="" className="h-8 w-8 object-contain" />
            <span className="max-w-[60vw] truncate">{nombre}</span>
          </Link>
          <div className="flex items-center gap-2">
          {modoApp && (
            <Link
              href={ruta("/")}
              aria-label="Ir a la página de la liga"
              title="Página de la liga"
              className="flex min-h-11 min-w-11 items-center justify-center rounded-xl bg-black/15 px-3 py-2"
            >
              <Globe size={22} aria-hidden="true" />
            </Link>
          )}
          <button
            ref={botonMenu}
            type="button"
            aria-controls="menu-movil"
            aria-label={abierto ? "Cerrar menú" : "Abrir menú"}
            aria-expanded={abierto}
            onClick={() => setAbierto((v) => !v)}
            className="min-h-11 min-w-11 rounded-xl bg-black/15 px-3 py-2 text-2xl leading-none"
          >
            {abierto ? <X size={22} aria-hidden="true" /> : <Menu size={22} aria-hidden="true" />}
          </button>
          </div>
        </header>
        {/* El contenido de la página se separa de esta barra con el padding superior de <main> (admin/layout). */}
        <div
          id="menu-movil"
          hidden={!abierto}
          className="fixed inset-x-0 bottom-0 top-16 z-30 overflow-y-auto bg-liga p-4 text-liga-texto"
        >
          {lista}
        </div>
      </div>
    </>
  );
}

const RUTAS_INSTAGRAM = ["/admin/instagram", "/admin/encuadres"];

/**
 * Contenido del panel: si la liga no tiene el editor de Instagram en su plan,
 * en lugar de esas páginas se muestra un aviso con el enlace a Mi plan.
 */
export function ContenidoPanel({
  funciones = null,
  children,
}: {
  funciones?: string[] | null;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const { ruta } = useLiga();
  const modoApp = useModoApp();
  const sinInstagram = funciones !== null && !funciones.includes("instagram");
  const { esEntrenador } = useRol();
  const enInstagram = RUTAS_INSTAGRAM.some((r) => pathname.startsWith(ruta(r).split("?")[0]));

  if (esEntrenador) {
    const permitida = RUTAS_ENTRENADOR_PANEL.some((r) => {
      const destino = ruta(r).split("?")[0];
      return r === "/admin" ? pathname === destino : pathname.startsWith(destino);
    });
    if (!permitida) {
      return <Aviso tipo="info">Como entrenador puedes ver tu equipo, los partidos y las estadísticas.</Aviso>;
    }
    return <>{children}</>;
  }

  if (sinInstagram && enInstagram) {
    return (
      <Aviso tipo="info">
        {modoApp ? "Tu plan no incluye el editor de Instagram." : "Tu plan no incluye el editor de Instagram. Está disponible en los planes Liga y Liga Pro."}{" "}
        <Link href={ruta("/admin/plan")} className="font-bold underline">
          Ver mi plan
        </Link>
      </Aviso>
    );
  }
  return <>{children}</>;
}
