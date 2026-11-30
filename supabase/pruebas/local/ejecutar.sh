#!/usr/bin/env bash
# =====================================================================
# Prueba LOCAL y desechable de la migración 007 (ver LEEME.md).
# Crea un clúster PostgreSQL temporal, sin red (solo un socket en la
# carpeta temporal), carga el esquema mínimo, aplica la 007 real del
# repositorio, ejecuta los casos y la prueba de concurrencia, y borra
# todo al terminar. No usa Supabase, ni PRUEBAS ni producción.
#
# Uso: bash supabase/pruebas/local/ejecutar.sh
# Requiere initdb, pg_ctl y psql de PostgreSQL 15 o posterior.
# =====================================================================
set -euo pipefail

AQUI="$(cd "$(dirname "$0")" && pwd)"
RAIZ="$(cd "$AQUI/../../.." && pwd)"
MIGRACION="$RAIZ/supabase/migraciones/007_conservar_administrador.sql"
PUERTO="${PUERTO:-54329}"

for h in initdb pg_ctl psql; do
  command -v "$h" >/dev/null || { echo "Falta '$h' (PostgreSQL 15+). Ver supabase/pruebas/local/LEEME.md"; exit 2; }
done

DATOS="$(mktemp -d "${TMPDIR:-/tmp}/q007.XXXXXX")"
detener() { pg_ctl -D "$DATOS/pg" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$DATOS"; }
trap detener EXIT

initdb -D "$DATOS/pg" -U postgres --auth=trust -E UTF8 --locale=C >/dev/null
pg_ctl -D "$DATOS/pg" -l "$DATOS/log" -w \
  -o "-p $PUERTO -k $DATOS -c listen_addresses=''" start >/dev/null

psql_como() { # psql_como <usuario> [args...]
  local u="$1"; shift
  psql -X -q -P pager=off -h "$DATOS" -p "$PUERTO" -U "$u" -d quinteto -v ON_ERROR_STOP=1 "$@"
}

psql -X -q -h "$DATOS" -p "$PUERTO" -U postgres -d postgres -c "create database quinteto" >/dev/null
echo "PostgreSQL local: $(psql -X -At -h "$DATOS" -p "$PUERTO" -U postgres -d postgres -c 'show server_version')"

echo "— Esquema mínimo"
psql_como postgres -f "$AQUI/esquema_minimo.sql" >/dev/null
echo "— Migración 007 (archivo real del repositorio)"
psql_como postgres -f "$MIGRACION" >/dev/null
echo "— Casos secuenciales"
psql_como postgres -f "$AQUI/prueba_007.sql"

FALLAS=$(psql_como postgres -At -c "select count(*) from public.prueba_resultados where not ok")
TOTAL=$(psql_como postgres -At -c "select count(*) from public.prueba_resultados")

echo "— Concurrencia"
bash "$AQUI/concurrencia.sh" "$DATOS" "$PUERTO" || FALLAS=$((FALLAS + 1))
TOTAL=$((TOTAL + 1))

echo "— Regresión G-5j / DA6 (clúster desechable independiente)"
# Cierra el primer clúster antes de crear el segundo para limitar recursos.
pg_ctl -D "$DATOS/pg" -m fast -w stop >/dev/null
bash "$AQUI/regresion_g5j.sh" || FALLAS=$((FALLAS + 1))
TOTAL=$((TOTAL + 1))

echo
echo "Resultado: $((TOTAL - FALLAS))/$TOTAL comprobaciones superadas"
[ "$FALLAS" -eq 0 ]
