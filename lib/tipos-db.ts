/**
 * Filas de las tablas de Supabase tal como están en el esquema final
 * (migraciones 001 + 002 + 006). Para consultas que piden columnas concretas,
 * usa `Pick<…BD, "col1" | "col2">`; para `select("*")`, la fila completa.
 *
 * Notas del esquema:
 * - `partidos.fecha` y `partidos.hora` son TEXT (no date).
 * - `estado` y `fase` son texto libre en la base de datos; los valores
 *   habituales se listan como ayuda, pero se tipan como string.
 */

export type AdminTemporadaBD = {
  id: number;
  nombre: string;
  fecha_inicio: string | null;
  fecha_fin: string | null;
  activa: boolean;
  created_at: string;
  liga_id: string;
};

export type EquipoBD = {
  id: number;
  created_at: string;
  nombre: string | null;
  slug: string | null;
  logo: string | null;
  color: string | null;
  color_principal: string | null;
  color_secundario: string | null;
  ganados: number | null;
  perdidos: number | null;
  liga_id: string;
};

export type JugadorBD = {
  id: number;
  created_at: string;
  nombre: string | null;
  slug: string | null;
  posicion: string | null;
  equipo: string | null;
  foto: string | null;
  numero: number | null;
  ppg: number | null;
  rpg: number | null;
  apg: number | null;
  liga_id: string;
};

/** Valores habituales de `partidos.fase` (texto libre en BD). */
export type FasePartido = "serie_regular" | "finales";

export type PartidoBD = {
  id: number;
  created_at: string;
  equipo_local: string | null;
  equipo_visitante: string | null;
  fecha: string | null;
  hora: string | null;
  cancha: string | null;
  estado: string | null;
  puntos_local: number | null;
  puntos_visitante: number | null;
  temporada_id: number;
  fase: string;
  liga_id: string;
};

/** Valores habituales de `estadisticas_partido.estado` (texto libre en BD). */
export type EstadoJugadorPartido = "jugó" | "no_jugo" | "lesionado";

export type EstadisticaPartidoBD = {
  id: number;
  partido_id: number;
  jugador_id: number;
  puntos: number;
  asistencias: number;
  rebotes: number;
  faltas: number;
  flagrantes: number;
  tiros_encestados: number;
  tiros_fallados: number;
  estado: string;
  created_at: string;
  temporada_id: number;
  liga_id: string;
  equipo: string | null;
};

export type DisenoBD = {
  id: string;
  titulo: string;
  tipo: string;
  archivo: string;
  url: string;
  publicado: boolean;
  creado_en: string;
  jugador: string | null;
  categoria: string | null;
  jornada: string | null;
  liga_id: string;
};

/** Vista `estadisticas_jugadores` (promedios por jugador y temporada). */
export type EstadisticaJugadorVistaBD = {
  jugador_id: number;
  ppg: number | null;
  rpg: number | null;
  apg: number | null;
  partidos_jugados: number;
  liga_id: string;
  temporada_id: number;
};

/** Tabla `planes` (catálogo). `max_*` en null = ilimitado. */
export type PlanBD = {
  codigo: string;
  nombre: string;
  precio_mensual_dop: number;
  precio_anual_dop: number | null;
  dias_prueba: number | null;
  max_equipos: number | null;
  max_jugadores: number | null;
  max_administradores: number | null;
  max_anotadores: number | null;
  max_entrenadores: number | null;
  max_almacenamiento_mb: number | null;
  funciones: string[];
  activo: boolean;
  orden: number;
};

export type CicloSuscripcion = "prueba" | "mensual" | "anual" | "cortesia";
export type EstadoSuscripcion = "prueba" | "activa" | "gracia" | "solo_lectura" | "cortesia";

export type ConsumoLiga = {
  equipos: number;
  jugadores: number;
  administradores: number;
  anotadores: number;
  entrenadores: number;
  consulta: number;
  almacenamiento_mb: number;
};

/** Respuesta de la función `resumen_plan(p_liga)`. */
export type ResumenPlan = {
  plan: PlanBD;
  ciclo: CicloSuscripcion | null;
  inicio_el: string | null;
  vence_el: string | null;
  cancelada_en: string | null;
  estado: EstadoSuscripcion;
  hoy: string;
  dias_gracia: number;
  consumo: ConsumoLiga;
};

/** Fila de `resumen_plataforma()`. */
export type ResumenLigaPlataforma = {
  liga_id: string;
  slug: string;
  nombre: string;
  estado_liga: string;
  plan_codigo: string | null;
  plan_nombre: string | null;
  ciclo: CicloSuscripcion | null;
  vence_el: string | null;
  estado_suscripcion: EstadoSuscripcion;
  consumo: ConsumoLiga;
  limites: Partial<Record<keyof ConsumoLiga, number | null>>;
};

export type CuentaPago = { banco: string; tipo: string; numero: string; titular: string };

/** Valor de `plataforma_configuracion` clave 'datos_pago'. */
export type DatosPago = { cuentas: CuentaPago[]; instrucciones: string; whatsapp: string };

export type TipoAviso = "prueba_7" | "prueba_1" | "vence_7" | "vence_1" | "pago_confirmado" | "pago_rechazado";

/** Fila de `avisos_liga(p_liga)`; `datos` varía según el tipo. */
export type AvisoLiga = {
  tipo: TipoAviso;
  clave: string;
  datos: {
    vence_el?: string;
    faltan?: number;
    plan?: string;
    cancelada?: boolean;
    ciclo?: string;
    estado?: string;
    periodo_desde?: string | null;
    periodo_hasta?: string | null;
    motivo?: string | null;
  };
};

/** Fila de `vencimientos_semana()`. */
export type VencimientoSemana = {
  liga_id: string;
  slug: string;
  nombre: string;
  plan_codigo: string | null;
  ciclo: CicloSuscripcion | null;
  vence_el: string;
  estado: "prueba" | "activa" | "gracia" | "solo_lectura";
  contacto_nombre: string | null;
  contacto_telefono: string | null;
  whatsapp_enviado: boolean;
};

export type EstadoPago = "pendiente" | "confirmado" | "rechazado" | "anulado";
export type MetodoPago = "transferencia" | "deposito" | "efectivo" | "paypal" | "otro";

/** Tabla `pagos`. */
export type PagoBD = {
  id: string;
  liga_id: string;
  plan_codigo: string;
  ciclo: "mensual" | "anual";
  monto_dop: number;
  monto_esperado_dop: number;
  monto_final_dop: number | null;
  metodo: MetodoPago;
  referencia: string | null;
  fecha_comprobante: string;
  fecha_pago_validada: string | null;
  comprobante_ruta: string | null;
  estado: EstadoPago;
  periodo_desde: string | null;
  periodo_hasta: string | null;
  registrado_por: string | null;
  registrado_en: string;
  confirmado_por: string | null;
  confirmado_en: string | null;
  motivo_rechazo: string | null;
  notas: string | null;
};

/** Pago con los datos de su liga y de la suscripción actual (panel de plataforma). */
export type PagoPlataforma = PagoBD & {
  liga_nombre: string;
  liga_slug: string;
  suscripcion_plan: string | null;
  suscripcion_ciclo: CicloSuscripcion | null;
  suscripcion_vence_el: string | null;
};

/** Fila de `suscripciones` (panel de plataforma). */
export type SuscripcionPlataforma = {
  liga_id: string;
  plan_codigo: string;
  ciclo: CicloSuscripcion;
  inicio_el: string;
  vence_el: string | null;
  cancelada_en: string | null;
};

/** Fila de `actividades_liga` (migración 018): calendario de actividades del año de cada liga. */
export type ActividadLigaBD = {
  id: number;
  liga_id: string;
  tipo:
    | "aniversario"
    | "inauguracion"
    | "inicio_torneo"
    | "fin_torneo"
    | "viaje_nacional"
    | "viaje_internacional"
    | "amistoso"
    | "otro";
  titulo: string;
  descripcion: string | null;
  fecha_inicio: string;
  fecha_fin: string | null;
  hora: string | null;
  lugar: string | null;
  rival: string | null;
  resultado: string | null;
  publica: boolean;
  creado_en: string;
  actualizado_en: string;
};

/* ---- Tesorería (migración 021): todas las tablas llevan liga_id ---- */

export type AdminCuentaBD = {
  id: number;
  nombre: string;
  tipo: string;
  saldo_inicial: number;
  activa: boolean;
  liga_id: string;
};

export type AdminCategoriaBD = {
  id: number;
  nombre: string;
  tipo: "Ingreso" | "Egreso";
  activa: boolean;
  liga_id: string;
};

export type AdminIntegranteBD = {
  id: number;
  nombre: string;
  apellido: string | null;
  telefono: string | null;
  correo: string | null;
  tipo: string;
  estado: string;
  jugador_id: number | null;
  fecha_ingreso: string | null;
  liga_id: string;
};

export type AdminCuotaBD = {
  id: number;
  temporada_id: number | null;
  integrante_id: number | null;
  nombre: string;
  monto: number;
  fecha_vencimiento: string | null;
  estado: "Pendiente" | "Parcial" | "Pagada" | "Cancelada";
  observacion: string | null;
  liga_id: string;
};

export type AdminPagoBD = {
  id: number;
  cuota_id: number;
  cuenta_id: number | null;
  fecha: string;
  monto: number;
  metodo_pago: string | null;
  referencia: string | null;
  observacion: string | null;
  liga_id: string;
};

export type AdminIngresoBD = {
  id: number;
  temporada_id: number | null;
  categoria_id: number | null;
  integrante_id: number | null;
  cuenta_id: number | null;
  fecha: string;
  concepto: string;
  monto: number;
  metodo_pago: string | null;
  observacion: string | null;
  liga_id: string;
};

export type AdminEgresoBD = {
  id: number;
  temporada_id: number | null;
  categoria_id: number | null;
  cuenta_id: number | null;
  fecha: string;
  concepto: string;
  monto: number;
  metodo_pago: string | null;
  beneficiario: string | null;
  observacion: string | null;
  liga_id: string;
};

export type AdminActividadBD = {
  id: number;
  temporada_id: number | null;
  nombre: string;
  tipo: string;
  fecha: string | null;
  hora: string | null;
  lugar: string | null;
  observacion: string | null;
  liga_id: string;
};

export type AdminAsistenciaBD = {
  id: number;
  actividad_id: number;
  integrante_id: number;
  estado: "Presente" | "Ausente" | "Excusado" | "Tarde";
  observacion: string | null;
  liga_id: string;
};
