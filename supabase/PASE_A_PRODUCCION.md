# Quinteto Pro · Pase a producción

## Estado actual (verificado el 2026-12-04)

> **El pase ya se hizo.** Lo que sigue debajo de esta sección es el historial
> de cómo se preparó y se ensayó; se conserva como referencia.

- **Código en producción:** `libavime.vercel.app` sirve `main` en `d73c124`
  (despliegue `dpl_CjZ63SaefvVJd8DDYYnU35S946od`, promovido a mano por EMMI el
  2026-12-04). Historia: el 2026-12-01 se integró `quinteto-pro` en `main`
  (`4a14e29`, merge de `7770821`) y se añadió `/reset-password` (`6bb6817`); el
  2026-12-03/04 entraron el rediseño, las gráficas, las correcciones de código
  (fases 1–5) y la fusión `d73c124`.
- **Base de datos de producción:** tiene el esquema multi-liga (la tabla
  `ligas` responde y las páginas públicas cargan sin `PGRST205`). **Falta
  confirmar** con una consulta de solo lectura qué migraciones exactas se
  aplicaron el 2026-12-01 (en especial `007`, `009` y `010`). La `008` no
  formaba parte del pase.
- **Verificación pública del 2026-12-04:** portada, `/ligas`, clasificación,
  resultados, estadísticas, ficha de jugador, `/login` y `/reset-password` →
  200; liga inexistente → 404; `/sitemap.xml` (14 URLs) y `/robots.txt` en
  vivo; ningún correo en el JavaScript público.
- **Pruebas en PRUEBAS el 2026-12-03** sobre el código publicado:
  `aislamiento.py` 31/31, `compatibilidad.py` 15/15, `plataforma.py` 47/47.

**Vercel: el dominio no se mueve solo.** Desde que el alias se asignó a mano,
un push a `main` crea un despliegue `production` en estado READY pero
`libavime.vercel.app` sigue en el anterior. Después de cada publicación hay
que **promover** el despliegue nuevo (Vercel → despliegue → ⋯ → Promote) y
verificar el sitio. Para volver atrás: promover el despliegue anterior (solo
revierte el código, no la base de datos).

**Pendientes tras el pase:**
- Borrar en Vercel la variable `NEXT_PUBLIC_LIBAVIME_ADMIN_EMAIL` (el código ya
  no la usa).
- Confirmar las migraciones aplicadas en producción (token de producción de
  corta duración + consulta de solo lectura, con autorización de EMMI).
- Revocar los tokens de Supabase y GitHub que ya no se usen.
- Seguridad: R-1b-post, E-1 y la Decisión 16 (ver «Seguridad: estado y
  verificaciones»), además de revisar `app/api/ligas/miembros/route.ts`.

---

## Historial de preparación del pase

> **Esta guía no autoriza el pase.** Se ejecuta solo con el «adelante con el
> pase» de EMMI, y cada operación de producción con su propia autorización.
> Documentos vigentes: *Auditoría de seguridad membresías y permisos v2.7*,
> *Plan de correcciones de seguridad v1.8* y *Especificación técnica SaaS v1.2*.
> La rama remota `quinteto-pro` está en `7770821` (padre `758bdd0`) e incluye
> la migración 010 y los cambios de aplicación y pruebas. No está integrada en
> `main`. El 2026-11-30 Vercel creó para `7770821` un despliegue con destino
> `production` (`dpl_65Qgpg69e93Am8cvHyhcpqfRafJE`), pero la portada falló con
> `PGRST205`: producción todavía no tiene `public.ligas`. Se reasignó el alias
> `libavime.vercel.app` al despliegue anterior de `main`, `2c64f69`
> (`dpl_5FpjXHQ98kmSeDfsFF7LksHrzkJM`), y EMMI confirmó que el dominio abre.
> Por tanto, el dominio público sirve ahora `main`; el despliegue candidato de
> `quinteto-pro` no tiene ese alias. El `origin/quinteto-pro` local quedó
> atrasado en `758bdd0` al comprobarlo; el ref remoto de GitHub es `7770821`.
> La autorización anterior para preparar
> `002`–`007` y `009` **no autoriza** aplicar nada en producción. La migración
> `010_bloquear_escrituras_ligas_inactivas.sql` se ensayó localmente en
> PostgreSQL 16.16 y se aplicó y probó con fixtures en PRUEBAS, PostgreSQL
> 17.12, el 2026-11-30. Sigue aplicada en PRUEBAS. Las tres suites de
> aplicación también pasaron con la 010 presente: 31/31, 15/15 y 47/47.
> El 2026-11-30 se repitieron desde un snapshot limpio del commit exacto
> `758bdd0`; las tres salieron con código 0. Esta guía no autoriza el pase ni
> la aplicación en producción.
> **La 008 no entra en el pase.**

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
código desplegado. **Estado de Vercel (2026-11-30):** `libavime.vercel.app`
apunta a `main` (`2c64f69`). El candidato `7770821` dio `PGRST205` al buscar
`public.ligas`, que aún no existe en producción; no debe promoverse antes de
aplicar y verificar la 002. La corrida histórica
de las suites sobre HEAD `3a8e16d`, con la 009 pero antes de la 010, pasó
31/31, 15/15 y 47/47. Después de aplicar la 010 en PRUEBAS, las tres suites
pasaron sobre el árbol local basado en HEAD `4284d2a`; sus cambios de aplicación,
pruebas y migración se incorporaron después a `bc69ef9`. El 2026-11-30, las
tres suites se repitieron desde un snapshot limpio del commit exacto `758bdd0`:
`aislamiento.py` 31/31, `compatibilidad.py` 15/15 y `plataforma.py` 47/47,
todas con salida 0. GitHub `quinteto-pro` apunta a `7770821`, no integrado en
`main`. Vercel conserva ese despliegue con destino `production`, pero el alias
público fue devuelto a `main` `2c64f69`; el candidato no sirve el dominio
público. El ref local `origin/quinteto-pro` estaba atrasado en `758bdd0` al
comprobarlo. Ninguna corrida de suites verifica un despliegue de producción.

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
| 2a | Ejecutar `supabase/preflight/guardia_g5j.sql` por separado, en modo de solo lectura. Debe devolver una fila con `postgres_existe = true` y `g5j_ok = true` | Claude | No seguir ni enviar el lote |
| 2b | Ensayar la 010 en local y PRUEBAS, incluidas las escrituras bloqueadas en estados pendiente/suspendida, la reactivación por plataforma y la aprobación. **Completado el 2026-11-30** en PostgreSQL 16.16 local y PostgreSQL 17.12 en PRUEBAS. Las suites pasaron primero sobre el árbol basado en HEAD `4284d2a` y se repitieron el 2026-11-30 desde un snapshot limpio del commit exacto `758bdd0`: 31/31, 15/15 y 47/47, todas con salida 0. La 010 sigue aplicada en PRUEBAS | Claude | No seguir hasta recibir autorización expresa para el pase |
| 3 | Aplicar `002` a `007`, luego `009` y `010` **en una sola transacción**, solo tras completar 2b y recibir autorización expresa para el pase (sección *Aplicación conjunta 002–007 + 009 + 010*) | Claude | La transacción se deshace entera. No reintentar sin revisar el error |
| 4 | Lecturas de solo lectura: objetos de 002–007 presentes y funciones/triggers de 010 (`es_admin_liga_activa`, `validar_liga_activa_para_escritura`, `bloquear_escritura_liga_inactiva`, `bloquear_edicion_liga_inactiva`, `aprobar_solicitud_liga`). Verificar `puede_administrar_archivo`, `miembros_conservar_administrador`, los 24 privilegios prohibidos por la 009 y los permisos funcionales | Claude | Detenerse antes del paso 7 |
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

## Aplicación conjunta 002–007 + 009 + 010 (paso 3)

### Guardia previa G-5j (paso 2a)

Antes de construir o enviar el lote, ejecutar por separado
`supabase/preflight/guardia_g5j.sql` en el proyecto de producción verificado,
con la API en modo de solo lectura. La consulta devuelve una fila y no modifica
datos, catálogos, roles ni privilegios. Debe cumplirse todo lo siguiente:

- `postgres_existe = true`;
- `g5j_ok = true`.

Si no devuelve exactamente una fila, hay un error, o `g5j_ok` es `false`,
detener el pase antes de enviar el lote. No intentar reparar ACL ni cambiar
roles como parte de esta comprobación. El resultado `true` solo acredita la
condición G-5j sobre la ACL predicha para la función nueva; no sustituye las
demás guardias ni garantiza por sí solo que las migraciones completas pasen.
La consulta es independiente y no se agrega al texto de migración.

**Construcción del texto** (mecánica, sin modificar los archivos):

1. Comprobar que cada archivo de `002` a `007`, y los archivos `009` y `010`, tienen
   exactamente una línea `begin;` (su primera sentencia) y una línea `commit;`
   (su última).
2. Formar un único texto: `begin;`, después el contenido de `002`…`007`,
   `009` y `010`, en ese orden **sin** las líneas `begin;` y `commit;` de cada
   archivo, y `commit;` al final. Sin ningún otro añadido.
3. Registrar la SHA-256 de cada archivo y la del texto conjunto antes de
   enviarlo.

**Evidencia (2026-11-28):**

| Comprobación | Dónde | Resultado |
| --- | --- | --- |
| Aplicarlas juntas frente a por separado | Local, PostgreSQL 16, datos sintéticos | Mismo esquema y mismos datos |
| Fallo forzado durante la 006, con `ON_ERROR_STOP` 1 y 0 | Local | Estado idéntico al inicial: no queda nada de 002–006 |
| Una transacción explícita con un error a mitad, por la API | PRUEBAS, PostgreSQL 17.12 | La API deshace toda la transacción, `create table` incluido |
| Operaciones de Storage de 004/005, con reversión forzada y lectura previa/posterior | PRUEBAS, PostgreSQL 17.12 | Las operaciones llegaron a la excepción final y la transacción se revirtió; las 12 columnas del inventario posterior coincidieron con el previo |
| Lecturas previas en producción (solo lectura) | Producción, PostgreSQL 17.6 | La 002 no está aplicada; las 8 tablas, las columnas y las vistas son las esperadas; 0 `slug` duplicados o en conflicto; 0 estadísticas sin temporada; los 4 administradores tienen cuenta |

**Pendiente de verificar:** que las operaciones de Storage de 004/005 también
funcionen en producción. La prueba reversible de PRUEBAS no demuestra
equivalencia: producción usa PostgreSQL 17.6, PRUEBAS 17.12, y producción
conserva políticas heredadas distintas. Si una operación falla en el pase,
la transacción se deshace entera y no queda nada aplicado.

### Validación posterior (2026-11-30)

| Comprobación | Dónde | Resultado y límite |
|---|---|---|
| I1: guardias, G-F, P-O, V-F y lote 002–007 + 009 | Local, PostgreSQL 16.16, datos sintéticos | 259 pasos registrados; lote confirmado; V-F1 `hallazgos = 0`. Las hipótesis de resolución se confirmaron solo en PostgreSQL 16.16. No es una ejecución de la API ni de PostgreSQL 17 |
| Regresión G-5j/DA6 | Local, PostgreSQL 16.16 | 2/2: ACL normal permite aplicar 007; DA6 se bloquea en la preflight y 007, al probarse directamente, falla al crear el trigger y revierte la transacción |
| Migración 009 y privilegios | PRUEBAS, PostgreSQL 17.12 | 009 aplicada. Los 24 privilegios efectivos `TRUNCATE`, `REFERENCES` y `TRIGGER` de `anon`/`authenticated` en las cuatro tablas quedaron revocados; los permisos funcionales comprobados se conservaron |
| Suites de aplicación con 009 presente | PRUEBAS | `aislamiento.py` 31/31, `compatibilidad.py` 15/15 y `plataforma.py` 47/47; todas con salida 0. Corresponden al código de aplicación en HEAD `3a8e16d`, no al commit final del pase |
| Suites de aplicación después de aplicar 010 | PRUEBAS, PostgreSQL 17.12 | `aislamiento.py` 31/31, `compatibilidad.py` 15/15 y `plataforma.py` 47/47. Se ejecutaron desde el árbol local basado en HEAD `4284d2a`; los cambios probados de aplicación, suites y migración se incorporaron a `bc69ef9`. Solo se actualizó un comentario de cabecera de la 010 después de las suites; no se repitieron sobre el commit |
| Repetición final de las suites sobre el commit | PRUEBAS, PostgreSQL 17.12; snapshot limpio de `758bdd0` | `aislamiento.py` 31/31, `compatibilidad.py` 15/15 y `plataforma.py` 47/47; todas con salida 0. Se ejecutaron las limpiezas y fixtures previstos por cada suite |
| Comprobación manual de páginas con Next | Local, variables de PRUEBAS, ligado a `127.0.0.1:3931` | `/liga-nueva`, estadísticas, jugadores y equipos respondieron 200; al visitar `/liga-demo/admin` sin sesión se sirvió `/login` con 200. No es una comprobación de despliegue |
| Ensayo reversible de Storage (004/005) | PRUEBAS, PostgreSQL 17.12 | Las operaciones de Storage se completaron y revirtieron; inventario previo y posterior idéntico. No prueba producción |
| Despliegue candidato y restauración del dominio | Vercel, 2026-11-30 | El despliegue `7770821` (`dpl_65Qgpg69e93Am8cvHyhcpqfRafJE`) recibió `GET /` y falló con `PGRST205` porque producción aún no tiene `public.ligas`. Se reasignó `libavime.vercel.app` al despliegue de `main` `2c64f69` (`dpl_5FpjXHQ98kmSeDfsFF7LksHrzkJM`); EMMI confirmó que el dominio abre. No se modificó Supabase |

La aplicación de 009 en PRUEBAS también creó la entrada de historial
`20261130165420 / 009_restringir_privilegios`. Esa fila describe PRUEBAS, no
producción. Antes y después del pase se debe leer el historial del proyecto de
producción y dejar constancia del método usado para registrar la migración.

### Bloqueo nuevo: migración 010 (2026-11-30)

La 010 bloquea `INSERT`, `UPDATE` y `DELETE` de filas en ligas pendientes o
suspendidas, también desde rutas con `service_role`, mantiene disponible el
cambio de estado desde plataforma y hace atómica la aprobación de la solicitud,
la liga, su temporada y su primer administrador. Storage aplica el bloqueo por
sus políticas RLS y las rutas del servidor verifican el estado antes de escribir
con `service_role`.
No se añade un trigger a `storage.objects`: en producción no está acreditado
que el ejecutor pueda crear triggers en esa tabla. La migración se ensayó
localmente en PostgreSQL 16.16 y se aplicó y probó en PRUEBAS (PostgreSQL
17.12); **sigue aplicada en PRUEBAS, no en producción**. La invitación de Auth
es una operación externa y no forma parte de la transacción SQL.
Los triggers por fila no bloquean `TRUNCATE` directo por un rol privilegiado;
las rutas de la aplicación no usan esa operación.

**Evidencia del ensayo de 010 (2026-11-30):**

| Comprobación | Dónde | Resultado y límite |
|---|---|---|
| Migración 010 | PRUEBAS, PostgreSQL 17.12 | Aplicada; figura en el historial como `20261130183422 / 010_bloquear_escrituras_ligas_inactivas` |
| INSERT/UPDATE/DELETE en las ocho tablas objetivo | PRUEBAS, fixtures sintéticos | 48/48 operaciones sobre ligas pendiente y suspendida rechazadas con `liga_no_activa` |
| Escrituras en liga activa | PRUEBAS | INSERT, UPDATE y DELETE permitidos en las ocho tablas |
| Edición de datos de liga y cambio de estado | PRUEBAS | La edición de presentación se rechaza en estados inactivos; la transición de estado y la edición una vez activa funcionan |
| Helper de Storage y permisos de funciones | PRUEBAS | Resultados esperados con identidad sintética; **no** se simuló una petición de Storage ni se evaluaron sus políticas RLS |
| Aprobación de solicitud | PRUEBAS | Crea liga activa, temporada y administrador; la repetición se rechaza sin crear otra liga |
| Limpieza y estado final | PRUEBAS | Fixtures eliminados dentro del bloque. Los conteos coinciden con la lectura previa; no quedan ligas ni solicitudes `qp010` |
| Regresión local de 010 | PostgreSQL 16.16, clúster desechable | 48 rechazos y casos de escritura activa, estados, helper de Storage, ACL y aprobación; clúster borrado |

**Comprobado en PRUEBAS (2026-11-30):** las tres suites de aplicación pasaron
con la 010 presente; `plataforma.py` incluyó aprobación desde la aplicación.
La corrida se hizo sobre el árbol local basado en HEAD `4284d2a`; los cambios
de aplicación, pruebas y migración se incorporaron a `bc69ef9`. Solo se actualizó
un comentario de cabecera de la 010 después de esa corrida. El 2026-11-30 se
repitieron las suites desde un snapshot limpio del commit exacto `758bdd0`, con
resultados 31/31, 15/15 y 47/47 y código de salida 0. El ensayo de 010 no prueba
la RLS real de Storage para una escritura en una liga inactiva. La aplicación
de 010 en PRUEBAS no autoriza incluirla en producción.

### Límites de la matriz local

- En N3a/N3d, la falta de `USAGE` produjo un error directo de PostgreSQL antes
  de las guardias previstas. El lote se revirtió; esos casos **no prueban**
  G-3 ni G-5b. No interpretar el error como un bypass ni como una prueba de la
  guardia objetivo.
- P-O falla si falta el rol `postgres`. Antes de usarlo, comprobar
  `postgres_existe = true`; su tolerancia a la ausencia del rol sigue
  pendiente de corrección.
- El grupo C de P-O no se pudo preparar sin que G-5 bloqueara antes. Se registra
  como no probado, no como condición aprobada por la matriz.
- La 009 no revoca INSERT, UPDATE ni DELETE a `anon`. La migración conserva el
  diseño de RLS y no decide por sí sola si esos privilegios deben retirarse.
  Ese alcance requiere una decisión separada; no ampliar la migración durante
  el pase sin aprobar y probar el cambio.
- H12 queda pendiente. No condiciona la protección F-1b estricta elegida para
  la matriz.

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
- **009 (`supabase/migraciones/009_restringir_privilegios.sql`):** EMMI
  autorizó incluirla en el pase después de validarla en PRUEBAS. SHA-256 actual:
  `1d63b76d85fa2087c82eb9f902bc80e9d2b98eb76cc33c7f44677156180cd4b5`. Retira
  `TRUNCATE`, `REFERENCES` y `TRIGGER` a `PUBLIC`, `anon` y `authenticated` en
  las cuatro tablas de plataforma. No revoca el CRUD de `anon`; esa decisión
  sigue separada.
- **G-5j/DA6:** la preflight y la migración 007 reales pasaron la regresión
  local 2/2 en PostgreSQL 16.16. PRUEBAS no prueba por sí sola las ACL de
  producción; se ejecuta la preflight del paso 2a allí antes del lote.
- **I1 y H12:** la matriz completa de I1 se ejecutó localmente en PostgreSQL
  16.16. H12 sigue pendiente, pero no condiciona F-1b estricta. Los límites de
  N3a/N3d, P-O y el grupo C se describen en *Límites de la matriz local*.
- **Pruebas de aplicación:** los resultados 30/30, 32/32 y 43/43 son de
  corridas históricas. También hay una corrida anterior a 010, con 009 en
  PRUEBAS y HEAD `3a8e16d`: 31/31, 15/15 y 47/47. Tras aplicar 010 en PRUEBAS,
  las suites volvieron a pasar 31/31, 15/15 y 47/47 sobre el árbol local basado
  en HEAD `4284d2a`; los cambios probados de aplicación, pruebas y migración se
  incorporaron a `bc69ef9`. Después se repitieron desde un snapshot limpio del
  commit exacto `758bdd0`: 31/31, 15/15 y 47/47, todas con salida 0.
  GitHub `quinteto-pro` apunta ahora a `7770821`, que no está integrado en
  `main`. Vercel conserva el despliegue candidato `7770821`, pero el alias
  público volvió a `main` `2c64f69` tras el `PGRST205`. El ref local
  `origin/quinteto-pro` estaba atrasado en `758bdd0` durante la comprobación.
  Antes del pase hay que revisar y aprobar el conjunto exacto de commits y
  archivos.

## Después

- La portada de `libavime.vercel.app` sigue siendo LIBAVIME. La plataforma
  vive en `/ligas`, `/registro` y `/plataforma`.
- Para repetir el ensayo, usar datos sintéticos, sin copiar datos reales de
  producción, y su propia autorización (reiniciar PRUEBAS es destructivo).
- Después del pase, con autorización expresa: R-1b-post y, antes de aprobar
  ligas nuevas, la Decisión 16 (`libavime-admin`).
