"use client";

import { createContext, useContext, type ReactNode } from "react";
import { Aviso } from "@/app/components/ui";
import { nombreRol } from "@/lib/planes";

type ValorRol = { rol: string; esAdministrador: boolean };

const RolContext = createContext<ValorRol>({ rol: "", esAdministrador: false });

export function RolProvider({ rol, children }: { rol: string; children: ReactNode }) {
  return (
    <RolContext.Provider value={{ rol, esAdministrador: rol === "Administrador" }}>
      {children}
    </RolContext.Provider>
  );
}

export function useRol() {
  return useContext(RolContext);
}

/** Aviso para miembros que no son administradores. No muestra nada a los administradores. */
export function SoloLectura() {
  const { rol, esAdministrador } = useRol();
  if (esAdministrador) return null;
  return (
    <div className="mb-4">
      <Aviso tipo="info">
        Tu rol en esta liga es {nombreRol(rol)}: puedes ver esta página, pero solo los administradores pueden hacer cambios.
      </Aviso>
    </div>
  );
}
