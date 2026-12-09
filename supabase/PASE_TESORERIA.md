# Quinteto Pro · Pase a producción de la tesorería unificada

> **Pase hecho el 2026-12-09.** Paso 0 correcto (LIBAVIME en Liga Pro de
> cortesía, sin vencimiento). Respaldo en `~/Respaldos/quinteto-pro/2026-12-09-1831/`
> (solo en el Mac de EMMI). 021, 022 y 023 aplicadas en producción, cada una
> con su autorización y su comprobación correcta. `main` = `ab09e86`; EMMI
> promovió `dpl_7qgSHKpVanCzDB1dM3BuX5FYYAp3` y verificó la tesorería en vivo.
> Para volver atrás solo el código: promover `dpl_chW9BbJttkT2vBZKiYwLfSxCzj5D`
> (`23b4978`). U3: LIBAVIME ADM redirige a la tesorería nueva (`libavime-admin`
> `0d59553`; volver atrás: promover `dpl_GgpXhj7eCSDFMYj4eaxmG6AFHLVn`). Los 4
> usuarios activos de la app antigua están en Miembros; el de Asistencia figura
> como Consulta y conserva su rol por `admin_usuarios` (no borrar esa tabla al
> retirar la app sin antes cambiarle el rol en Miembros).

> **Esta guía no autoriza nada.** Cada operación en producción (incluidas
> las lecturas) necesita la autorización expresa de EMMI, una por una. El
> pase empieza solo con su «adelante con el pase».

## Qué se publica

| Paso | Commit (`quinteto-pro`) | Migración | Qué cambia en la base |
|---|---|---|---|
| U1 · Base multi-liga | `cf48f1e` | `021_tesoreria_multiliga.sql` | `liga_id` en las 9 tablas de la tesorería (lo existente queda en LIBAVIME), coherencia entre ligas, roles Tesorero y Asistencia en `miembros_liga`, permisos por liga y por plan (función `tesoreria` = Liga Pro), guardia de liga suspendida o vencida |
| Permisos del servidor | `bc9759d` | `022_service_role_tesoreria.sql` | `service_role` con todos los privilegios en las tablas `admin_*` (idempotente) |
| Categorías por liga | `38d02b1` | `023_categorias_por_liga.sql` | El nombre de una categoría es único dentro de cada liga, no en toda la base |
| U2 · Páginas | `68bad2d`, `bc9759d`, `badd6bd`, `38d02b1` | — | Tesorería dentro del panel de cada liga: resumen, cuentas, categorías, cuotas, pagos, ingresos, egresos, integrantes, actividades, asistencias y reportes |

Cada migración tiene su `_revertir.sql`. La 008 sigue **fuera** del pase.

**Decisiones de EMMI que este pase respeta**
- La tesorería es de **Liga Pro**: cualquier liga que contrate Liga Pro la
  tiene sola, sin pasos manuales.
- **LIBAVIME conserva todos los beneficios** (Liga Pro de cortesía) hasta que
  EMMI diga lo contrario.
- Roles **Tesorero** y **Asistencia** en Miembros, sin contar para los límites.
- La tesorería antigua (LIBAVIME ADM) **sigue funcionando** durante y después
  del pase: lo que crea sigue quedando en LIBAVIME. Se retira después (U3).

**Orden: primero la base, después el código.** Las páginas nuevas leen
`liga_id` y `rol_tesoreria`, que no existen sin la 021.

## Antes de empezar (EMMI)

1. Token de Supabase de **producción** de corta duración en `.env.produccion`:
   uno de **solo lectura** para los pasos 0 y 1; el de escritura solo para los
   pasos 2–4. Revocarlos al terminar.
2. Elegir un momento en que nadie esté usando la tesorería antigua (~20 minutos).

## Pasos (cada uno, una autorización)

| # | Orden | Tipo | Qué debe salir |
|---|---|---|---|
| 0 | `python3 -I pase.py previo_tesoreria` | Lectura | LIBAVIME en `liga_pro`, ciclo `cortesia`, sin vencimiento y `plan_trae_tesoreria: true`; `columnas_liga_id: 0`; `categorias_duplicadas: 0`; `integrantes_con_jugador_de_otra_liga: 0`; se anotan los conteos de `filas` y de políticas |
| 1 | `python3 -I pase.py respaldo` | Lectura | Copia en `~/Respaldos/quinteto-pro/<fecha-hora>/` (700/600, datos personales: no se muestra) |
| 2 | `python3 -I pase.py migrar 021` | Escritura | `columnas_liga: 9`, `filas_fuera_de_libavime: 0`, 4 políticas `tesoreria_*` en cada una de las 9 tablas, roles con Tesorero y Asistencia |
| 3 | `python3 -I pase.py migrar 022` | Escritura | `true` en las 11 tablas |
| 4 | `python3 -I pase.py migrar 023` | Escritura | `["UNIQUE (liga_id, nombre, tipo)"]` |
| 5 | Comprobar la tesorería antigua | Navegador | EMMI entra a LIBAVIME ADM: el resumen y los saldos muestran lo mismo que antes |
| 6 | Integrar `quinteto-pro` en `main` y push | Git | Vercel construye el despliegue de `main` |
| 7 | Promover el despliegue | Vercel (EMMI) | SR. RODRIGO da el enlace exacto del despliegue de `main` |
| 8 | Verificación en vivo | Navegador | `/libavime/admin/tesoreria` muestra las mismas cifras que LIBAVIME ADM; los conteos del paso 0 no cambian |

Si el paso 0 muestra algo distinto de lo esperado (por ejemplo, LIBAVIME sin
Liga Pro), **se detiene el pase** y se decide con EMMI antes de seguir.

## Volver atrás

- **Solo el código:** promover el despliegue anterior de `main` (`23b4978`).
  Es compatible con la base nueva: no usa la tesorería.
- **La base, en orden inverso:** `023_…_revertir`, `022_…_revertir`
  (informativa), `021_…_revertir`. La reversión de la 021 borra las filas de
  tesorería que **no** sean de LIBAVIME (las de otras ligas creadas después
  del pase) y recrea las políticas originales: solo con autorización expresa.

## Después del pase (U3, aparte)

1. Redirigir LIBAVIME ADM a `/libavime/admin/tesoreria`.
2. Retirar la aplicación antigua cuando EMMI lo decida.
