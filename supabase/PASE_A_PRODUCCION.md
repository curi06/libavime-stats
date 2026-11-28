# Quinteto Pro · Pase a producción

> **Esta guía no autoriza el pase.** Se ejecuta solo con el «adelante con el
> pase» de EMMI, y cada operación de producción con su propia autorización.
> Documentos vigentes: *Auditoría de seguridad membresías y permisos v2.7*,
> *Plan de correcciones de seguridad v1.8* y *Especificación técnica SaaS v1.2*.
> **Migraciones del pase: 002 a 007, aplicadas en una sola transacción**
> (decisión de EMMI del 2026-11-28). **La 008 no entra en el pase.**

Ensayado dos veces el 2026-11-26 sobre una copia fresca de producción
(datos y 57 políticas de seguridad reales). El segundo ensayo incluyó
todo lo hecho hasta el commit 7a576d5 (colores por liga en Instagram,
crédito por liga, /cuenta). Resultado:

| Prueba | Resultado |
|---|---|
| Migraciones 002 → 006 en orden | sin errores, ~2,5 s en total |
| Copia de datos (21 partidos, 417 filas, 44 jugadores, 108 diseños) | idéntica |
| Récords de la portada y portada de la final | iguales al sitio en vivo |
| Editor de Instagram de LIBAVIME (7 diseños + descarga) | sin cambios visuales |
| Código **actual** sobre la base migrada (`compatibilidad.py`) | 15/15 |
| Aislamiento entre ligas (`aislamiento.py`) | 31/31 |
| Plataforma, miembros y acceso (`plataforma.py`) | 30/30 |
| Páginas de LIBAVIME con el código nuevo | todas 200, récords correctos |

**Clave:** el orden es *primero la base, después el código*. Volver a publicar
la versión anterior en Vercel **solo revierte el código, no la base**: la base
queda migrada. Eso es seguro únicamente si el código desplegado funciona con
la base migrada. En el ensayo del 2026-11-26, `compatibilidad.py` dio 15/15
sobre 002–006, pero probó el comportamiento de la base por la API, no el
código desplegado. **Pendiente de verificar:** qué commit está desplegado hoy
en producción y que funcione con 002–007.

## Antes de empezar (la administradora)

1. Crear un token de Supabase con **escritura** sobre el proyecto de
   producción (`ialqgoofturuqrsdfwrl`) y guardarlo en un archivo nuevo
   `.env.produccion` como `SUPABASE_ACCESS_TOKEN=...` (no se sube a GitHub).
   Revocarlo al terminar. Ya existe un `.env.produccion` creado para
   consultas de solo lectura: no se reutiliza, y EMMI decide si se revoca su
   token antes de crear el de escritura.
2. Confirmar que no hay un partido en curso (la planilla no se usa durante
   los ~15 minutos del pase).

## Pasos

| # | Paso | Quién | Si falla |
|---|---|---|---|
| 1 | **Respaldo parcial** (sección *Respaldo parcial*): exportar en modo lectura los datos de `public`, la lista de políticas y la definición de las funciones. No incluye `auth.users` ni Storage y **no es una recuperación completa** | Claude | No seguir |
| 2 | Comprobar que las vistas `estadisticas_jugadores*` tienen las mismas columnas y tipos que las de 001 (comprobado en solo lectura el 2026-11-28: coinciden) | Claude | No seguir |
| 3 | Aplicar `002` a `007` **en una sola transacción** (sección *Aplicación conjunta 002–007*). Se envía una sola vez por la API, en modo escritura | Claude | La transacción se deshace entera y no queda nada aplicado. No reintentar sin revisar el error |
| 4 | Lecturas de solo lectura: objetos de 002–007 presentes (`ligas`, `miembros_liga`, `ligas.configuracion`, `liga_de_archivo(text)`, `mi_rol_en_liga(uuid)`, `estadisticas_partido.temporada_id`) y trigger `miembros_conservar_administrador` activo | Claude | Detenerse antes del paso 7 |
| 4c | **La 008 (E-2) no se aplica en esta fase.** Decisión de EMMI del 2026-11-28: queda fuera del pase y se reprograma después de probar `libavime-admin`. El archivo `supabase/migraciones/008_es_administrador_stable.sql` no se aplica | — | — |
| 4b | Mitigación de seguridad: quitar el **listado público** del bucket `libavime-disenos` (ver sección *Mitigación: listado público de diseños*). Solo si Emmi lo autoriza expresamente en ese pase | Claude | Volver a crear la política anterior (SQL de reversión en la sección) |
| 5 | Verificar con lecturas que el sitio actual sigue igual (portada, estadísticas, galería, planilla) | Claude | Revisar antes de publicar código |
| 6 | Registrar a la administradora en `administradores_plataforma` (por su correo) | Claude | — |
| 7 | Integrar en `main` **solo el commit aprobado por EMMI**, subir y **promover** el despliegue en Vercel (el dominio no se mueve solo) | Claude | Promover el despliegue anterior en Vercel. **No revierte la base** |
| 8 | Verificar en vivo: `/` y `/libavime`, redirecciones (`/estadisticas` → `/libavime/estadisticas`), `/ligas`, `/registro`, `/libavime/admin` con su cuenta | Claude + administradora | Volver al despliegue anterior |
| 9 | Supabase → Authentication → URL Configuration: Site URL y `https://libavime.vercel.app/bienvenida**` en *Redirect URLs* (ver `CORREO_INVITACIONES.md`, paso 4) | Administradora (guiada) | Las invitaciones no llevan a crear contraseña |
| 10 | (Opcional) SMTP con Gmail para que las invitaciones lleguen por correo (`CORREO_INVITACIONES.md`). Sin esto el panel entrega un enlace para WhatsApp | Administradora (guiada) | Se usa el enlace por WhatsApp |
| 11 | Revocar el token de producción | Administradora | — |

## Mitigación: listado público de diseños (paso 4b)

**Origen:** auditoría de seguridad del 2026-11-27, hallazgo 1. Es la Fase 1
(mitigación); la Fase 2 (borradores en un bucket privado con URLs firmadas)
está diseñada pero **no implementada**.

**Requisito:** se ejecuta solo durante un pase **expresamente autorizado por
Emmi**, después de aplicar `004` y `005` (paso 3) y antes de verificar el
sitio (paso 5). Si Emmi no lo autoriza en ese pase, se omite y el pase sigue
igual.

### Problema

Los borradores y los diseños publicados se guardan en el mismo bucket
público `libavime-disenos` (`<liga_id>/<uuid>.jpg`). Hay una política de
lectura (`SELECT` sobre `storage.objects`) sin restricción de rol que permite
a cualquiera, sin sesión, **listar** el bucket: así se obtienen las rutas de
los borradores y, como el bucket es público, se pueden abrir.

- Hoy en producción se llama **"Lectura publica de diseños LIBAVIME"**
  (`for SELECT to anon, authenticated using (bucket_id = 'libavime-disenos')`,
  según la copia de políticas exportada para el ensayo).
- Las migraciones la mantienen: `liga_storage_lectura` incluye
  `'libavime-disenos'` (`004_storage_por_liga.sql:73-74`,
  `005_plataforma.sql:49-50`).

### Cambio

Quitar `libavime-disenos` de las políticas de lectura de Storage. **No** se
cambia el bucket (sigue `public = true`) ni la tabla `libavime_disenos`.

```sql
begin;
-- 1) Política heredada de LIBAVIME (si existe en producción).
drop policy if exists "Lectura publica de diseños LIBAVIME" on storage.objects;
-- 2) Política de las migraciones, sin el bucket de diseños.
drop policy if exists liga_storage_lectura on storage.objects;
create policy liga_storage_lectura on storage.objects for select
  using (bucket_id in ('Equipos', 'Jugadores', 'Ligas'));
commit;
```

Antes de ejecutarlo, revisar con una lectura de `pg_policies` que no quede
**ninguna otra** política `SELECT` sobre `storage.objects` que incluya
`libavime-disenos`; si aparece, quitar el bucket también de esa política.

### Lo que sigue funcionando

- **Los diseños publicados siguen accesibles por su URL pública**
  (`…/storage/v1/object/public/libavime-disenos/…`): un bucket público sirve
  sus archivos sin pasar por estas políticas. La galería pública, Instagram,
  los enlaces ya compartidos y `/api/disenos/descargar` (usa la llave de
  servicio) no dependen del listado.
- El código no lista el bucket en ningún lugar (no hay `.list(`), así que
  ninguna pantalla depende de esta política.

### Advertencia: esto NO protege lo que ya se conoce

Quitar el listado solo impide **descubrir** rutas. Cualquier archivo cuya URL
pública ya se conozca (borradores incluidos: copiada, compartida, guardada
en el historial o en una caché) **se sigue pudiendo abrir** mientras esté en
el bucket público. Las rutas usan un UUID aleatorio, así que no se pueden
adivinar, pero la privacidad real de los borradores solo llega con la Fase 2.

### Verificación (después del cambio)

1. Lectura de `pg_policies`: ninguna política `SELECT` de `storage.objects`
   menciona `libavime-disenos`.
2. Sin sesión, listar `libavime-disenos` devuelve una lista vacía o un error
   (no rutas).
3. Sin sesión, la URL pública de un diseño **publicado** carga la imagen.
4. La galería de `/libavime` muestra los diseños publicados y, con sesión de
   administradora, los borradores.
5. `/api/disenos/descargar?id=<publicado>` descarga el archivo.

### Reversión (si algo dejara de funcionar)

```sql
begin;
drop policy if exists liga_storage_lectura on storage.objects;
create policy liga_storage_lectura on storage.objects for select
  using (bucket_id in ('Equipos', 'Jugadores', 'libavime-disenos', 'Ligas'));
commit;
```

## Aplicación conjunta 002–007 (paso 3)

**Construcción del texto** (mecánica, sin modificar los archivos):

1. Comprobar que cada archivo de `002` a `007` tiene exactamente una línea
   `begin;` (su primera sentencia) y una línea `commit;` (su última).
2. Formar un único texto: `begin;`, después el contenido de `002`…`007` en
   ese orden **sin** esas dos líneas de cada archivo, y `commit;` al final.
   Sin ningún otro añadido.
3. Registrar la SHA-256 de cada archivo y la del texto conjunto antes de
   enviarlo.

**Evidencia (2026-11-28):**

| Comprobación | Dónde | Resultado |
| --- | --- | --- |
| Aplicarlas juntas frente a por separado | Local, PostgreSQL 16, datos sintéticos | Mismo esquema y mismos datos |
| Fallo forzado durante la 006, con `ON_ERROR_STOP` 1 y 0 | Local | Estado idéntico al inicial: no queda nada de 002–006 |
| Una transacción explícita con un error a mitad, por la API | PRUEBAS, PostgreSQL 17.12 | La API deshace toda la transacción, `create table` incluido |
| Crear una política en `storage.objects` por la API (prueba que se deshace) | PRUEBAS | Funciona. El catálogo no muestra que `postgres` herede del propietario `supabase_storage_admin`; no se sabe por qué funciona, pero funciona |
| Lecturas previas en producción (solo lectura) | Producción, PostgreSQL 17.6 | La 002 no está aplicada; las 8 tablas, las columnas y las vistas son las esperadas; 0 `slug` duplicados o en conflicto; 0 estadísticas sin temporada; los 4 administradores tienen cuenta |

**Pendiente de verificar:** que crear políticas en `storage.objects` por la
API también funcione en producción (misma plataforma; no comprobado). Si no
funcionara, la transacción se desharía entera sin dejar nada aplicado.

## Respaldo parcial (paso 1)

- **Cubre:** los datos de las tablas de `public`, la lista de políticas y la
  definición de las funciones, como referencia para reconstruir o comparar.
- **No cubre:** `auth.users` ni otros esquemas de Supabase, los archivos de
  Storage, concesiones y roles, ni una restauración automática. **No es una
  recuperación completa.**
- **Pendiente:** la herramienta (`copiar-datos` no está en el repositorio),
  el destino cifrado fuera del repositorio y de carpetas sincronizadas, el
  acceso (solo EMMI) y la conservación. Lo decide EMMI. Contiene datos
  personales: no se imprime ni se comparte.

## Seguridad: estado y verificaciones

Fuentes: auditoría v2.7 y plan v1.8. Esta sección resume su estado y **no
autoriza** ninguna operación.

- **R-1 (`admin_usuarios`):** la investigación está documentada (plan v1.8,
  sección 2). R-1a a R-1f se ejecutaron en producción en solo lectura y el
  riesgo crítico **no se confirmó con la evidencia disponible**. R-1b
  (`role_table_grants`) no fue concluyente. La propuesta
  `supabase/propuestas/admin_usuarios_escritura_restringida.sql` **no se
  aplica**.
- **Pendientes, cada uno con su autorización:** E-1 (P2, retirar a `anon`
  INSERT, UPDATE y DELETE en `admin_usuarios`, después de probarlo en
  PRUEBAS); E-2 (la 008, fuera de este pase); G1 (regresión recomendada).
- **R-1b-post:** después del pase y solo con autorización expresa, una
  consulta de solo lectura con `has_table_privilege` sobre `admin_usuarios`,
  `miembros_liga` y `administradores_plataforma` para `anon` y
  `authenticated`. Sustituye a R-1b.
- **R-2 (`miembros_liga`):** nota de evidencia histórica no verificada, sin
  nivel ni prioridad. Se retira la consulta T0-a de la versión anterior de
  esta guía.
- **Pruebas de la 007, por corridas separadas (no se suman):** prueba local
  30/30 y, con G3/G4, 32/32; en PRUEBAS, `aislamiento.py` 31/31,
  `compatibilidad.py` 15/15 y `plataforma.py` 43/43 y después 47/47, con el
  código del árbol de trabajo de cada momento, sin identificar.
  **Ninguna corrida es todavía del código candidato del pase.**

## Después

- La portada de `libavime.vercel.app` sigue siendo LIBAVIME. La plataforma
  vive en `/ligas`, `/registro` y `/plataforma`.
- Para repetir el ensayo, usar datos sintéticos, sin copiar datos reales de
  producción, y su propia autorización (reiniciar PRUEBAS es destructivo).
- Después del pase, con autorización expresa: R-1b-post y, antes de aprobar
  ligas nuevas, la Decisión 16 (`libavime-admin`).
