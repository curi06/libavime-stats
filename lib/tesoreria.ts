import type {
  AdminCuentaBD,
  AdminCuotaBD,
  AdminEgresoBD,
  AdminIngresoBD,
  AdminPagoBD,
} from "@/lib/tipos-db";
import { formatoPrecio } from "@/lib/planes";

/** Roles de tesorería (los devuelve la función rol_tesoreria de la base). */
export type RolTesoreria = "Administrador" | "Tesorero" | "Asistencia" | "Consulta";
export type AreaTesoreria = "finanzas" | "operacion";

const ROLES_TESORERIA: RolTesoreria[] = ["Administrador", "Tesorero", "Asistencia", "Consulta"];

/** Valida el valor recibido de la base (cualquier otra cosa = sin acceso). */
export function rolTesoreriaValido(valor: unknown): RolTesoreria | null {
  return ROLES_TESORERIA.includes(valor as RolTesoreria) ? (valor as RolTesoreria) : null;
}

/** Igual que tesoreria_puede(…, escribir := false) en la base. */
export function puedeVer(rol: RolTesoreria | null | undefined, area: AreaTesoreria) {
  if (!rol) return false;
  if (area === "finanzas") return rol === "Administrador" || rol === "Tesorero" || rol === "Consulta";
  return true;
}

/** Igual que tesoreria_puede(…, escribir := true) en la base. */
export function puedeEscribir(rol: RolTesoreria | null | undefined, area: AreaTesoreria) {
  if (!rol) return false;
  if (area === "finanzas") return rol === "Administrador" || rol === "Tesorero";
  return rol === "Administrador" || rol === "Asistencia";
}

/** "RD$ 1,500.00" (siempre con 2 decimales). */
export function formatoDinero(valor: number | null | undefined) {
  if (valor == null) return "—";
  return `RD$ ${Number(valor).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export { formatoPrecio };

/** Fecha de hoy "YYYY-MM-DD" en la zona horaria de la liga (República Dominicana). */
export function fechaHoyLiga() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Santo_Domingo" }).format(new Date());
}

/** Tipos de cuenta y métodos de pago (iguales a los de la tesorería antigua). */
export const TIPOS_CUENTA = ["Efectivo", "Banco", "Transferencia", "Otro"] as const;
export const METODOS_PAGO = ["Efectivo", "Transferencia", "Depósito", "Cheque", "Otro"] as const;

/** Saldo actual de una cuenta: saldo_inicial + ingresos + pagos - egresos de esa cuenta. */
export function saldoActualCuenta(
  cuenta: Pick<AdminCuentaBD, "id" | "saldo_inicial">,
  ingresos: Pick<AdminIngresoBD, "cuenta_id" | "monto">[],
  pagos: Pick<AdminPagoBD, "cuenta_id" | "monto">[],
  egresos: Pick<AdminEgresoBD, "cuenta_id" | "monto">[]
) {
  const de = (filas: { cuenta_id: number | null; monto: number | null }[]) =>
    filas.filter((f) => f.cuenta_id === cuenta.id).reduce((t, f) => t + Number(f.monto || 0), 0);
  return Number(cuenta.saldo_inicial || 0) + de(ingresos) + de(pagos) - de(egresos);
}

const suma = (filas: { monto: number | null }[]) => filas.reduce((t, f) => t + Number(f.monto || 0), 0);

export type ResumenFinanzas = {
  dineroDisponible: number;
  ingresos: number;
  pagosCuotas: number;
  egresos: number;
  balance: number;
  cuotasPendientes: number;
  montoPendiente: number;
  cuotasVencidas: number;
  cobranza: number;
  hayMovimientos: boolean;
};

/**
 * Resumen financiero de una temporada. Mismas fórmulas que el inicio de la
 * tesorería antigua (libavime-admin/app/page.tsx):
 * - Dinero disponible: de las cuentas activas, saldo_inicial + ingresos + pagos - egresos
 *   de la cuenta, con TODOS los movimientos (no solo los de la temporada).
 * - Cuotas de la temporada: sin las canceladas. Pagos de la temporada: los de esas cuotas.
 * - Balance = ingresos + pagos de cuotas - egresos (de la temporada).
 * - Pendiente por cuota = max(monto - min(monto, pagado), 0).
 * - Cuotas pendientes: pagado < monto. Vencidas: además fecha_vencimiento < hoy.
 * - Cobranza = min(round(pagos / total de cuotas * 100), 100); 0 si no hay cuotas.
 *
 * `ingresos`, `egresos`, `cuotas` y `pagos` llegan completos (todas las temporadas);
 * `temporadaId` (si existe) los filtra.
 */
export function calcularResumen(args: {
  cuentas: Pick<AdminCuentaBD, "id" | "saldo_inicial" | "activa">[];
  ingresos: Pick<AdminIngresoBD, "temporada_id" | "cuenta_id" | "monto">[];
  egresos: Pick<AdminEgresoBD, "temporada_id" | "cuenta_id" | "monto">[];
  cuotas: Pick<AdminCuotaBD, "id" | "temporada_id" | "monto" | "estado" | "fecha_vencimiento">[];
  pagos: Pick<AdminPagoBD, "cuota_id" | "cuenta_id" | "monto">[];
  temporadaId: number | null;
  hoy: string;
}): ResumenFinanzas {
  const { cuentas, ingresos, egresos, cuotas, pagos, temporadaId, hoy } = args;

  const ingresosT = temporadaId ? ingresos.filter((i) => i.temporada_id === temporadaId) : ingresos;
  const egresosT = temporadaId ? egresos.filter((e) => e.temporada_id === temporadaId) : egresos;
  const cuotasT = cuotas.filter(
    (c) => (!temporadaId || c.temporada_id === temporadaId) && c.estado !== "Cancelada"
  );
  const idsCuotas = new Set(cuotasT.map((c) => c.id));
  const pagosT = pagos.filter((p) => idsCuotas.has(p.cuota_id));

  const totalIngresos = suma(ingresosT);
  const totalPagos = suma(pagosT);
  const totalEgresos = suma(egresosT);

  const dineroDisponible = cuentas
    .filter((c) => c.activa)
    .reduce((total, c) => {
      const delIngreso = suma(ingresos.filter((i) => i.cuenta_id === c.id));
      const delPago = suma(pagos.filter((p) => p.cuenta_id === c.id));
      const delEgreso = suma(egresos.filter((e) => e.cuenta_id === c.id));
      return total + Number(c.saldo_inicial || 0) + delIngreso + delPago - delEgreso;
    }, 0);

  const pagadoPorCuota = new Map<number, number>();
  pagosT.forEach((p) => pagadoPorCuota.set(p.cuota_id, (pagadoPorCuota.get(p.cuota_id) || 0) + Number(p.monto || 0)));

  const totalCuotas = suma(cuotasT);
  const montoPendiente = cuotasT.reduce((total, c) => {
    const monto = Number(c.monto || 0);
    const pagado = Math.min(monto, pagadoPorCuota.get(c.id) || 0);
    return total + Math.max(monto - pagado, 0);
  }, 0);
  const sinPagarTodo = cuotasT.filter((c) => (pagadoPorCuota.get(c.id) || 0) < Number(c.monto || 0));
  const cuotasVencidas = sinPagarTodo.filter((c) => c.fecha_vencimiento && c.fecha_vencimiento < hoy).length;

  return {
    dineroDisponible,
    ingresos: totalIngresos,
    pagosCuotas: totalPagos,
    egresos: totalEgresos,
    balance: totalIngresos + totalPagos - totalEgresos,
    cuotasPendientes: sinPagarTodo.length,
    montoPendiente,
    cuotasVencidas,
    cobranza: totalCuotas === 0 ? 0 : Math.min(Math.round((totalPagos / totalCuotas) * 100), 100),
    hayMovimientos: ingresosT.length + egresosT.length + cuotasT.length + pagosT.length > 0,
  };
}

/** "2026-12-09" → "09/12/2026" (sin desfase de zona horaria). */
export function fechaCorta(fecha: string | null | undefined): string {
  if (!fecha) return "—";
  const [a, m, d] = fecha.slice(0, 10).split("-");
  return a && m && d ? `${d}/${m}/${a}` : fecha;
}

/** Estado de una cuota según lo pagado (una cuota cancelada sigue cancelada). */
export function estadoCuota(
  monto: number,
  pagado: number,
  estadoActual: AdminCuotaBD["estado"]
): AdminCuotaBD["estado"] {
  if (estadoActual === "Cancelada") return "Cancelada";
  if (pagado <= 0) return "Pendiente";
  if (pagado >= monto) return "Pagada";
  return "Parcial";
}

/** Vencida: su fecha de vencimiento ya pasó y aún no está pagada ni cancelada. */
export function cuotaVencida(cuota: Pick<AdminCuotaBD, "fecha_vencimiento" | "estado">, hoy: string) {
  return (
    !!cuota.fecha_vencimiento &&
    cuota.fecha_vencimiento < hoy &&
    (cuota.estado === "Pendiente" || cuota.estado === "Parcial")
  );
}

/** Operación: tipos de integrante y de actividad, y estados de asistencia. */
export const TIPOS_INTEGRANTE = ["Jugador", "Entrenador", "Directivo", "Árbitro", "Mesa técnica", "Organizador", "Otro"] as const;
export const TIPOS_ACTIVIDAD = ["Liga", "Partido", "Reunión", "Actividad especial", "Otro"] as const;
export const ESTADOS_ASISTENCIA = ["Presente", "Ausente", "Excusado", "Tarde"] as const;

/** "40%" (0% si no hay total). */
export function porcentajeDe(valor: number, total: number) {
  return total ? `${Math.round((valor / total) * 100)}%` : "0%";
}
