# Quinteto Pro · Pase a producción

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

**Clave:** el código actual funciona sobre la base ya migrada. Por eso el
orden es *primero la base, después el código*, y si algo sale mal basta con
volver a publicar la versión anterior en Vercel (no hay que deshacer la base).

## Antes de empezar (la administradora)

1. Crear un token de Supabase con **escritura** sobre el proyecto de
   producción (`ialqgoofturuqrsdfwrl`) y guardarlo en un archivo nuevo
   `.env.produccion` como `SUPABASE_ACCESS_TOKEN=...` (no se sube a GitHub).
   Revocarlo al terminar.
2. Confirmar que no hay un partido en curso (la planilla no se usa durante
   los ~15 minutos del pase).

## Pasos

| # | Paso | Quién | Si falla |
|---|---|---|---|
| 1 | Respaldo: exportar todas las tablas a JSON (`copiar-datos` en modo lectura) y guardar la lista de políticas actuales | Claude | No seguir |
| 2 | Comprobar que las vistas `estadisticas_jugadores*` tienen las mismas columnas y tipos que las de 001 | Claude | Ajustar 002/006 antes de seguir |
| 3 | Aplicar `002_multiliga.sql` | Claude | La migración corre en una transacción: si falla no cambia nada |
| 4 | Aplicar `003`, `004`, `005`, `006` (en ese orden) | Claude | Igual que 3 |
| 5 | Verificar con lecturas que el sitio actual sigue igual (portada, estadísticas, galería, planilla) | Claude | Revisar antes de publicar código |
| 6 | Registrar a la administradora en `administradores_plataforma` (por su correo) | Claude | — |
| 7 | Integrar la rama `quinteto-pro` en `main`, subir y **promover** el despliegue en Vercel (el dominio no se mueve solo) | Claude | Promover el despliegue anterior en Vercel |
| 8 | Verificar en vivo: `/` y `/libavime`, redirecciones (`/estadisticas` → `/libavime/estadisticas`), `/ligas`, `/registro`, `/libavime/admin` con su cuenta | Claude + administradora | Volver al despliegue anterior |
| 9 | Supabase → Authentication → URL Configuration: Site URL y `https://libavime.vercel.app/bienvenida**` en *Redirect URLs* (ver `CORREO_INVITACIONES.md`, paso 4) | Administradora (guiada) | Las invitaciones no llevan a crear contraseña |
| 10 | (Opcional) SMTP con Gmail para que las invitaciones lleguen por correo (`CORREO_INVITACIONES.md`). Sin esto el panel entrega un enlace para WhatsApp | Administradora (guiada) | Se usa el enlace por WhatsApp |
| 11 | Revocar el token de producción | Administradora | — |

## Después

- La portada de `libavime.vercel.app` sigue siendo LIBAVIME. La plataforma
  vive en `/ligas`, `/registro` y `/plataforma`.
- Para repetir el ensayo: `reiniciar_pruebas.sql` → `001` → copiar datos →
  políticas de producción (las exportadas + `supabase/rls-libavime.sql`) →
  `002…006` → las tres suites de `supabase/pruebas`.
