# Pruebas locales de las migraciones 007 y la preflight G-5j

Verificación **aislada y desechable**:

- Crea un PostgreSQL temporal en una carpeta de `/tmp`, sin abrir ningún puerto de red (solo un socket local).
- Carga un esquema mínimo, aplica la migración 007 real del repositorio y ejecuta los casos.
- En un segundo clúster temporal, comprueba la consulta preflight G-5j y aplica la migración 007 real con ACL normal y con el escenario DA6 que debe bloquearla.
- Al terminar, borra todo.
- No usa Supabase, ni PRUEBAS ni producción.

## Qué comprueba

| Grupo | Casos |
| --- | --- |
| Nadie puede saltarse el trigger (C1–C7) | `authenticated` y `service_role` con la variable de mantenimiento activada en su sesión; acceso de una liga a otra; mover un administrador a otra liga; Planilla, Consulta y `anon` |
| Operaciones legítimas y bloqueos (L1–L13) | Agregar y quitar administradores; una sola sentencia que degrada a todos; degradar, desactivar o borrar al último administrador; cambios que no afectan al rol; reactivación; ligas independientes; administrador heredado de LIBAVIME |
| Mantenimiento y cascadas (M1–M3, K1–K2) | `postgres` sin y con la variable local; que la variable no sobreviva a la transacción; borrar una liga; borrar una cuenta de Auth |
| Concurrencia (3 escenarios) | Dos sesiones simultáneas que degradan a los dos únicos administradores: en READ COMMITTED vía la API REST y vía las rutas `/api` (`service_role`), y en REPEATABLE READ |
| G-5j / DA6 | La preflight de solo lectura pasa con los privilegios normales; si el ACL predeterminado de funciones retira EXECUTE al propietario `postgres`, la preflight bloquea la aplicación real de 007 y la transacción no deja función ni trigger |

Las peticiones de la API se simulan como lo hace PostgREST:

- conexión con `authenticator` (`NOINHERIT`), seguida de `SET ROLE authenticated | service_role | anon`;
- el usuario se identifica con `request.jwt.claims`.

Así, `session_user` vale `authenticator`, igual que en Supabase. Esto es lo que demuestra que la excepción de mantenimiento no está al alcance de la API.

## Requisitos

PostgreSQL 15 o posterior, con `initdb`, `pg_ctl` y `psql` en el `PATH`. En este equipo está instalado PostgreSQL 16 de Homebrew en `/opt/homebrew/opt/postgresql@16/bin`.

## Ejecutar

Desde la raíz del repositorio:

```bash
PATH="/opt/homebrew/opt/postgresql@16/bin:$PATH" bash supabase/pruebas/local/ejecutar.sh
```

Para ejecutar solo la regresión G-5j/DA6:

```bash
PATH="/opt/homebrew/opt/postgresql@16/bin:$PATH" bash supabase/pruebas/local/regresion_g5j.sh
```

El resultado esperado es una tabla con todos los casos en `OK`, tres líneas ✅ de concurrencia, `Regresión G-5j/DA6: 2/2` y `Resultado: N/N comprobaciones superadas`. El código de salida es 0 si todo pasa y 1 si algo falla.

## Limitaciones

- `ligas` está reducida a las columnas que usan el trigger y los permisos.
- Las demás funciones y políticas son copia literal de `001` y `002`. Si esas migraciones cambian, hay que actualizar `esquema_minimo.sql`.
- En la prueba principal de 007, el dueño de las funciones es el superusuario local `postgres`. En Supabase, `postgres` no es superusuario y es dueño de las tablas, así que también salta RLS dentro de las funciones `SECURITY DEFINER`.
- No prueba Auth, Storage ni las rutas `/api` de la aplicación. Eso lo cubre `supabase/pruebas/plataforma.py` contra PRUEBAS, con la 007 aplicada allí.
- La regresión G-5j/DA6 comprueba localmente solo la predicción de ACL y el fallo de `CREATE TRIGGER` con la 007; no demuestra que la configuración de roles o ACL de producción sea igual. El preflight de producción debe ejecutarse aparte y con autorización.
- En la regresión G-5j/DA6, `i1_super` es el superusuario local y `postgres` se crea como rol no superusuario, para reproducir el control de la 007 que se omitía cuando el ejecutor era superusuario.
