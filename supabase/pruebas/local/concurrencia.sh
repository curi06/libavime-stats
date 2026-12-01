#!/usr/bin/env bash
# =====================================================================
# Concurrencia de la 007: la liga A tiene dos administradores (a1, a2).
# Dos sesiones simultáneas degradan cada una a uno de ellos. Por separado
# las dos son válidas; juntas dejarían la liga sin administrador.
# Se espera que la segunda falle y que A conserve exactamente un admin.
#
# Lo llama ejecutar.sh:  concurrencia.sh <carpeta_socket> <puerto>
# =====================================================================
set -uo pipefail
SOCK="$1"; PUERTO="$2"
A='00000000-0000-0000-0000-0000000000aa'
A1='11111111-0000-0000-0000-000000000001'
A2='11111111-0000-0000-0000-000000000002'
LOG="$(mktemp -d "${TMPDIR:-/tmp}/q007c.XXXXXX")"
trap 'rm -rf "$LOG"' EXIT

pg() { psql -X -q -h "$SOCK" -p "$PUERTO" -d quinteto "$@"; }

restaurar() {
  pg -U postgres -c "update public.miembros_liga set rol='Administrador', activo=true
                     where liga_id='$A' and usuario_id in ('$A1','$A2')" >/dev/null
}
admins() { pg -U postgres -At -c "select public.admins_activos('$A')"; }

# rol_api: "authenticated" (API REST con la sesión del usuario) o
# "service_role" (rutas /api de la aplicación). Siempre entra como
# authenticator, igual que PostgREST.
peticion() { # peticion <rol_api> <usuario_jwt> <aislamiento> <espera_antes_de_update> <espera_despues> <usuario_a_degradar>
  local rol="$1" sub="$2" niv="$3" antes="$4" despues="$5" objetivo="$6"
  pg -U authenticator <<SQL
set role $rol;
select set_config('request.jwt.claims', '{"sub":"$sub"}', false);
begin isolation level $niv;
select count(*) from public.miembros_liga where liga_id = '$A';
select pg_sleep($antes);
update public.miembros_liga set rol = 'Consulta' where liga_id = '$A' and usuario_id = '$objetivo';
select pg_sleep($despues);
commit;
SQL
}

FALLAS=0
escenario() { # escenario <nombre> <rol_api> <aislamiento_s2> <patron_error_esperado_en_s2>
  local nombre="$1" rol="$2" niv="$3" patron="$4"
  restaurar
  # S1: degrada a a1 y mantiene la transacción abierta 3 s.
  peticion "$rol" "$A1" "read committed" 0 3 "$A1" >"$LOG/s1" 2>&1 &
  local pid=$!
  sleep 0.5
  # S2: toma su instantánea mientras S1 sigue abierta y degrada a a2 al segundo.
  peticion "$rol" "$A2" "$niv" 1 0 "$A2" >"$LOG/s2" 2>&1
  wait "$pid"
  local n; n="$(admins)"
  if grep -q "ERROR" "$LOG/s1"; then
    echo "❌ $nombre: S1 falló y no debía"; sed 's/^/     /' "$LOG/s1"; FALLAS=$((FALLAS + 1))
  elif ! grep -q "$patron" "$LOG/s2"; then
    echo "❌ $nombre: S2 no falló con «${patron}»"; sed 's/^/     /' "$LOG/s2"; FALLAS=$((FALLAS + 1))
  elif [ "$n" != "1" ]; then
    echo "❌ $nombre: la liga quedó con $n admins activos (se esperaba 1)"; FALLAS=$((FALLAS + 1))
  else
    echo "✅ $nombre: S2 rechazada ($patron) y A conserva 1 admin"
  fi
}

escenario "READ COMMITTED vía API REST (authenticated)" authenticated "read committed" "ultimo_administrador"
escenario "READ COMMITTED vía rutas /api (service_role)" service_role "read committed" "ultimo_administrador"
escenario "REPEATABLE READ (instantánea antigua)" authenticated "repeatable read" "could not serialize access"
restaurar
[ "$FALLAS" -eq 0 ]
