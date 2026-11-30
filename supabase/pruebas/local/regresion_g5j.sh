#!/usr/bin/env bash
# Regresión local y desechable de la preflight G-5j / DA6.
# Usa la consulta preflight y la migración 007 reales del repositorio.
# Solo abre un socket Unix dentro de su propia carpeta temporal.
set -euo pipefail

AQUI="$(cd "$(dirname "$0")" && pwd)"
RAIZ="$(cd "$AQUI/../../.." && pwd)"
PREFLIGHT="$RAIZ/supabase/preflight/guardia_g5j.sql"
MIGRACION="$RAIZ/supabase/migraciones/007_conservar_administrador.sql"
PUERTO="${PUERTO_G5J:-54342}"

for h in initdb pg_ctl psql; do
  command -v "$h" >/dev/null || { echo "Falta '$h' (PostgreSQL 15+)." >&2; exit 2; }
done
[[ -f "$PREFLIGHT" && -f "$MIGRACION" ]] || { echo "Falta la preflight o la migración 007." >&2; exit 2; }

BASE_TMP="${TMPDIR:-/tmp}"
DATOS="$(mktemp -d "$BASE_TMP/g5j-da6.XXXXXX")"
MARCA="$DATOS/.regresion-g5j"
touch "$MARCA"
detener() {
  if [[ "$DATOS" == "$BASE_TMP"/g5j-da6.* && -f "$MARCA" ]]; then
    pg_ctl -D "$DATOS/pg" -m immediate stop >/dev/null 2>&1 || true
    rm -rf -- "$DATOS"
  fi
}
trap detener EXIT

initdb -D "$DATOS/pg" -U i1_super --auth=trust -E UTF8 --locale=C >/dev/null
pg_ctl -D "$DATOS/pg" -l "$DATOS/postgres.log" -w \
  -o "-p $PUERTO -k $DATOS -c listen_addresses='' -c shared_memory_type=mmap -c dynamic_shared_memory_type=mmap" start >/dev/null

psql_como() { # psql_como <rol> <base> [argumentos de psql...]
  local rol="$1" base="$2"; shift 2
  psql -X -q -h "$DATOS" -p "$PUERTO" -U "$rol" -d "$base" -v ON_ERROR_STOP=1 "$@"
}

# i1_super prepara el entorno. La migración se ejecuta como el rol no
# superusuario postgres, igual que el ejecutor observado para el pase.
psql_como i1_super postgres -c "create role postgres login" >/dev/null
psql_como i1_super postgres -c "create database g5j_template owner postgres" >/dev/null
psql_como i1_super g5j_template -f "$AQUI/esquema_minimo.sql" >/dev/null
psql_como i1_super g5j_template -c "grant usage, create on schema public to postgres; grant usage on schema auth to postgres; alter table public.miembros_liga owner to postgres" >/dev/null
psql_como i1_super postgres -c "create database g5j_normal template g5j_template owner postgres" >/dev/null
psql_como i1_super postgres -c "create database g5j_da6 template g5j_template owner postgres" >/dev/null

echo "PostgreSQL local: $(psql_como i1_super postgres -At -c 'show server_version')"

preflight() {
  PGOPTIONS="-c default_transaction_read_only=on" \
    psql_como postgres "$1" -At -F '|' -f "$PREFLIGHT"
}

NORMAL=$(preflight g5j_normal)
if [[ "$NORMAL" != "t|f|t|t" ]]; then
  echo "FALLA preflight normal: esperado t|f|t|t; obtenido: $NORMAL" >&2
  exit 1
fi
psql_como postgres g5j_normal -f "$MIGRACION" >/dev/null
NORMAL_TRIGGER=$(psql_como postgres g5j_normal -At -F '|' -c "select to_regprocedure('public.miembros_conservar_administrador()') is not null, exists (select 1 from pg_trigger where tgrelid = 'public.miembros_liga'::regclass and tgname = 'miembros_conservar_administrador' and not tgisinternal)")
if [[ "$NORMAL_TRIGGER" != "t|t" ]]; then
  echo "FALLA aplicación normal de 007: función/trigger no encontrados ($NORMAL_TRIGGER)" >&2
  exit 1
fi
echo "OK ACL normal: preflight $NORMAL; 007 real aplicada; trigger presente"

# DA6 reproduce la ACL predeterminada que elimina EXECUTE para el propietario
# postgres. La preflight debe bloquearlo antes de enviar las migraciones.
psql_como i1_super g5j_da6 -c "alter default privileges for role postgres revoke execute on functions from postgres" >/dev/null
DA6=$(preflight g5j_da6)
if [[ "$DA6" != "t|f|f|f" ]]; then
  echo "FALLA preflight DA6: esperado t|f|f|f; obtenido: $DA6" >&2
  exit 1
fi

SALIDA="$DATOS/007-da6.txt"
if psql_como postgres g5j_da6 -f "$MIGRACION" >"$SALIDA" 2>&1; then
  echo "FALLA DA6: la migración 007 terminó con éxito y debía detenerse en CREATE TRIGGER." >&2
  cat "$SALIDA" >&2
  exit 1
fi
if ! grep -Eq "permission denied for function (public[.])?miembros_conservar_administrador" "$SALIDA"; then
  echo "FALLA DA6: el error no fue el rechazo esperado de CREATE TRIGGER." >&2
  cat "$SALIDA" >&2
  exit 1
fi
DA6_ROLLBACK=$(psql_como postgres g5j_da6 -At -F '|' -c "select to_regprocedure('public.miembros_conservar_administrador()') is null, not exists (select 1 from pg_trigger where tgrelid = 'public.miembros_liga'::regclass and tgname = 'miembros_conservar_administrador' and not tgisinternal)")
if [[ "$DA6_ROLLBACK" != "t|t" ]]; then
  echo "FALLA DA6: la transacción no dejó el estado inicial ($DA6_ROLLBACK)" >&2
  exit 1
fi
echo "OK DA6: preflight $DA6; 007 rechazada al crear el trigger; transacción revertida"
echo "Regresión G-5j/DA6: 2/2"
