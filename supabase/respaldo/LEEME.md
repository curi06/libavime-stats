# Copia de seguridad de 5Pro Sport

El plan gratis de Supabase no incluye copias, y ningún plan copia los archivos
de Storage. `respaldo.py` hace las dos cosas y **solo lee** producción.

## Qué incluye

- Base de datos: `public`, `auth` (cuentas) y `storage` (registro de archivos),
  todo leído del mismo instante.
- Archivos: fotos, logos, diseños y comprobantes.
- Un manifiesto con totales y huellas, para comprobar la copia.

**No incluye:** ajustes del panel de Supabase (correo, URLs, claves API),
secretos de Vault, variables de Vercel ni tablas internas sin permiso de
lectura (el programa las nombra).

## Antes de empezar

- PostgreSQL 17: `brew install postgresql@17` (convive con la 16).
- La dirección de **Connect → Session pooler**, con `[YOUR-PASSWORD]` tal cual.
- La contraseña de la base de datos y la clave secreta
  (**Settings → API Keys → Secret keys**).
- Una contraseña nueva para la copia, de 12 caracteres o más. **Sin ella la
  copia no se puede abrir.**

Las contraseñas las escribe EMMI en la Terminal: no se muestran ni se guardan.
Nunca van en el chat, en archivos ni en el comando.

## Uso

    python3 -I supabase/respaldo/respaldo.py copiar
    python3 -I supabase/respaldo/respaldo.py probar ~/Respaldos/5pro-sport/<archivo>.sparseimage

1. `copiar` crea el archivo cifrado (AES-256) en `~/Respaldos/5pro-sport/`. Si
   falta algún archivo, el nombre termina en `-INCOMPLETA`.
2. `probar` la restaura en una base temporal de este Mac, sin red, compara y la
   borra. Debe terminar en **COPIA CORRECTA**.
3. Guardar el archivo también fuera del Mac (USB o nube), y la contraseña en
   otro lugar.

Hacer una copia antes de cada migración y al menos una por semana.

## Si hay que recuperar

`probar` demuestra que los datos se recuperan; no levanta el sitio. Restaurar en
Supabase se hace en un **proyecto nuevo**, nunca encima del actual, y con la
autorización de EMMI.
