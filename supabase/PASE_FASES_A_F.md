# Quinteto Pro · Pase a producción de las Fases A–F (planes y cobros)

> **Esta guía no autoriza nada.** Cada operación en producción (incluidas
> las lecturas) necesita la autorización expresa de EMMI, una por una. El
> pase empieza solo con su «adelante con el pase».

## Qué se publica

| Fase | Commit (`quinteto-pro`) | Migración | Qué cambia en la base |
|---|---|---|---|
| A · Endurecimiento | `2d50762` | `011_endurecimiento.sql` | Miembros solo por API, anotador limitado al marcador, una temporada activa por liga (índice + RPC), límites de tamaño en buckets |
| B · Planes | `2266bd4` | `012_planes_suscripciones.sql` | Tablas `planes`, `suscripciones`, `plataforma_configuracion`, `auditoria`, `notificaciones`; columnas `activo` y `plan_deseado`. LIBAVIME queda en Liga Pro de cortesía; **cualquier otra liga, en Free Trial de 30 días desde el día del pase** |
| C · Límites | `a84c7cf` | `013_motor_limites.sql` | Solo lectura al vencer, límites por plan, cupo de almacenamiento |
| D · Cobros | `93b948a` | `014_pagos.sql` | Tabla `pagos`, bucket privado `comprobantes`, RPC de cobro, auditoría inmutable |
| E · Entrenadores | `2980553` | `015_entrenadores.sql` | Rol Entrenador con `equipo_id` |
| F · Avisos | `aec6e3d` | `016_avisos.sql` | Solo funciones |

Cada migración tiene su `_revertir.sql`. La 008 sigue **fuera** del pase.

**Orden obligatorio: primero la base, después el código.** El código de
`quinteto-pro` falla sin la 012 (pide la columna `activo`).

## Antes de empezar (EMMI)

1. Token de Supabase de **producción** de corta duración en `.env.produccion`
   (`SUPABASE_ACCESS_TOKEN=...`): primero uno de **solo lectura** para el
   paso 0; el de escritura solo para los pasos 1–3. Revocarlos al terminar.
2. Elegir un momento sin partidos en curso (la planilla no se usa durante el
   pase, ~30 minutos).
3. Decidir si en este pase se aplica también la mitigación **4b** (listado
   público de `libavime-disenos`, ver `PASE_A_PRODUCCION.md`).

## Paso 0 · Lecturas previas (solo lectura, una autorización cada una)

| # | Qué se comprueba | Por qué | Si no cuadra |
|---|---|---|---|
| 0a | Qué migraciones hay aplicadas: objetos de la 007 (`miembros_conservar_administrador`), privilegios de la 009, funciones de la 010 (`validar_liga_activa_para_escritura`, `es_admin_liga_activa`, `bloquear_escritura_liga_inactiva`) y que **no** existen aún `planes` ni `pagos` | La 011–016 dependen de la 010 y de la 009 (permisos explícitos). **Pendiente desde el 2026-12-04** | Detener el pase y aplicar primero lo que falte, con su propio ensayo |
| 0b | Administradores de LIBAVIME en `admin_usuarios` y en `miembros_liga` (sección 18 de la especificación) | Que nadie pierda el acceso | EMMI decide si se agrega a alguien antes |
| 0c | Ligas existentes, su estado y su consumo (equipos, jugadores, administradores, anotadores, almacenamiento) | Saber qué liga quedaría por encima de Free Trial (4 equipos, 60 jugadores, 1 administrador, 1 anotador, 250 MB) | EMMI decide plan o cortesía para esa liga antes de la 013 |
| 0d | Ligas con más de una temporada activa | El índice único de la 011 fallaría | Dejar una sola activa (EMMI elige cuál) |
| 0e | Valores de `miembros_liga.rol` y filas con `puede_planilla` | La 015 cambia la restricción de roles | Revisar antes de la 015 |

## Paso 1 · Respaldo parcial

Igual que en `PASE_A_PRODUCCION.md` (paso 1): datos de `public`, políticas
y definiciones de funciones, en modo lectura. No incluye `auth.users` ni
Storage y **no es una recuperación completa**.

## Paso 2 · Migraciones (escritura, una autorización por migración)

Una migración por vez, cada una en su propia transacción, con su lectura de
verificación antes de pasar a la siguiente:

| Orden | Archivo | Verificación inmediata (solo lectura) |
|---|---|---|
| 1 | `011_endurecimiento.sql` | Existen `activar_temporada`, el índice `admin_temporadas_una_activa_por_liga` y el trigger `limitar_columnas_anotador`; límites en los buckets |
| 2 | `012_planes_suscripciones.sql` | 4 planes; cada liga con suscripción; LIBAVIME `liga_pro` / `cortesia` / sin vencimiento; columnas `activo` |
| 3 | `013_motor_limites.sql` | Triggers `zzz_limitar_por_plan`; `liga_puede_escribir(LIBAVIME)` = verdadero; política `liga_storage_cupo` |
| 4 | `014_pagos.sql` | Tabla `pagos`; bucket `comprobantes` privado; trigger `auditoria_inmutable` |
| 5 | `015_entrenadores.sql` | Restricción de roles con Entrenador; `mi_rol_en_liga` de un admin de LIBAVIME sigue siendo Administrador |
| 6 | `016_avisos.sql` | Funciones `avisos_liga` y `vencimientos_semana` |
| (4b) | Mitigación de diseños, solo si EMMI la autoriza | Ver `PASE_A_PRODUCCION.md` |

Si una falla, su transacción se deshace entera: **no seguir** y revisar.
Para deshacer migraciones ya aplicadas, los `_revertir.sql` en orden inverso
(016 → 011). ⚠️ `014_pagos_revertir.sql` borra el historial de pagos y
`015_entrenadores_revertir.sql` borra las membresías de entrenador.

Entre el paso 2 y el paso 3 el sitio sigue sirviendo el código actual
(`5997fbd`) sobre la base nueva. Ver «Ensayo previo» abajo.

## Paso 3 · Código

1. Integrar `quinteto-pro` en `main` (avance rápido: `main` = `5997fbd` es
   antecesor de `aec6e3d`) y subir `main`.
2. Vercel crea el despliegue de producción, pero **el dominio no se mueve
   solo**: SR. RODRIGO entrega a EMMI el enlace exacto del despliegue de
   `main` (no el de la vista previa de `quinteto-pro`) y EMMI lo promueve.

## Paso 4 · Verificación en vivo

- Público: `/`, `/libavime`, clasificación, estadísticas (PDF con todas las
  columnas), resultados, `/ligas`, `/registro` (con planes).
- EMMI en `/libavime/admin`: panel, Mi plan (Liga Pro de cortesía), editor
  de Instagram y galería, jugadores (filtro de activos), planilla.
- EMMI en `/plataforma`: resumen de la semana, ligas con plan y consumo,
  pagos (vacío), **escribir los datos de pago** (cuentas, instrucciones y
  WhatsApp).
- Tesorería (`libavime-admin`): abre temporadas y muestra la activa.

## Paso 5 · Cierre

Revocar los tokens de producción. Actualizar este documento y la memoria con
los despliegues y la hora del pase.

## Volver atrás

- **Código:** promover en Vercel el despliegue anterior
  (`dpl_9cVLVhHeoEBy39zMMfQSJL7yErky`, `main` `5997fbd`). Solo revierte el
  código.
- **Base:** `_revertir.sql` en orden inverso, solo con autorización.

## Ensayo previo (en PRUEBAS) — hecho el 2026-12-09

- Código de producción `5997fbd` sobre PRUEBAS con 011–016: 11 páginas
  públicas y 10 del panel de LIBAVIME → todas 200, **0 errores** de
  JavaScript, de servidor o de base de datos.
- Código nuevo `aec6e3d`: las 9 suites **301/301** (aislamiento 31,
  compatibilidad 15, plataforma 49, endurecimiento 24, planes 37, límites 39,
  pagos 53, entrenadores 30, avisos 23) y el mismo recorrido sin errores.

Lo que se ensayó:

1. **Código actual sobre la base nueva:** levantar `5997fbd` contra PRUEBAS
   (que ya tiene 011–016) y recorrer portada, estadísticas, panel de
   LIBAVIME, planilla e Instagram. Cubre el rato entre el paso 2 y el 3 y la
   vuelta atrás de solo el código.
2. **Repetir las 9 suites** sobre `aec6e3d`: aislamiento, compatibilidad,
   plataforma, endurecimiento, planes, límites, pagos, entrenadores y avisos.
3. Necesita un token vigente de PRUEBAS (el actual caduca hacia el
   2026-12-10).

## Antes del primer cobro real (no bloquea el pase)

Decisión 10 (contador, NCF), Vercel Pro, condiciones de Supabase para
clientes de pago, términos y privacidad actualizados con 30 días de aviso,
aviso a las ligas que pasen a Free Trial o Básico, y corregir la tesorería
(Decisión 16) antes de aprobar la primera liga nueva.
