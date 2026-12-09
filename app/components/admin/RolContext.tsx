"use client";

import { createContext, useContext, type ReactNode } from "react";
import { Aviso } from "@/app/components/ui";
import { nombreRol } from "@/lib/planes";
import type { RolTesoreria } from "@/lib/tesoreria";

type EquipoEntrenador = { id: number; nombre: string };
type ValorRol = {
  rol: string;
  esAdministrador: boolean;
  esEntrenador: boolean;
  equipoEntrenador: EquipoEntrenador | null;
  /** Rol en la tesorería de la liga (null: sin acceso o el plan no la incluye). */
  rolTesoreria: RolTesoreria | null;
};

const RolContext = createContext<ValorRol>({
  rol: "",
  esAdministrador: false,
  esEntrenador: false,
  equipoEntrenador: null,
  rolTesoreria: null,
});

export function RolProvider({
  rol,
  equipoEntrenador = null,
  rolTesoreria = null,
  children,
}: {
  rol: string;
  equipoEntrenador?: EquipoEntrenador | null;
  rolTesoreria?: RolTesoreria | null;
  children: ReactNode;
}) {
  return (
    <RolContext.Provider
      value={{ rol, esAdministrador: rol === "Administrador", esEntrenador: rol === "Entrenador", equipoEntrenador, rolTesoreria }}
    >
      {children}
    </RolContext.Provider>
  );
}

export function useRol() {
  return useContext(RolContext);
}

/** Aviso para miembros que no son administradores. No muestra nada a los administradores. */
export function SoloLectura() {
  const { rol, esAdministrador, esEntrenador } = useRol();
  if (esAdministrador) return null;
  return (
    <div className="mb-4">
      <Aviso tipo="info">
        {esEntrenador
          ? "Tu rol en esta liga es Entrenador: solo puedes editar la foto, el número y la posición de los jugadores de tu equipo."
          : `Tu rol en esta liga es ${nombreRol(rol)}: puedes ver esta página, pero solo los administradores pueden hacer cambios.`}
      </Aviso>
    </div>
  );
}
