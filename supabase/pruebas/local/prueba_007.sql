-- =====================================================================
-- Casos secuenciales de la migración 007 (ver LEEME.md).
-- Se ejecuta como postgres sobre la base local creada por ejecutar.sh;
-- cambia de sesión con \connect para simular peticiones de la API REST
-- (session_user = authenticator + SET ROLE), igual que PostgREST.
-- =====================================================================

\set ON_ERROR_STOP on

-- Registro de resultados (sobrevive a los errores de cada caso)
create table public.prueba_resultados (n serial primary key, caso text, ok boolean, detalle text);
create function public.anotar(p_caso text, p_ok boolean, p_detalle text default '')
returns void language sql security definer set search_path = public as $$
  insert into public.prueba_resultados (caso, ok, detalle) values (p_caso, p_ok, p_detalle);
$$;
grant execute on function public.anotar(text, boolean, text) to public;

-- Ejecuta una sentencia con el rol ACTUAL (security invoker) y compara el
-- resultado con lo esperado:
--   ok                   → sin error y al menos una fila afectada
--   sin_filas            → sin error y ninguna fila (RLS la oculta)
--   ultimo_administrador → la rechaza el trigger 007
--   denegado             → 42501 (sin permiso o política WITH CHECK)
create function public.intentar(p_caso text, p_sql text, p_espera text, p_anotar boolean default true)
returns boolean language plpgsql security invoker as $$
declare
  v_filas bigint;
  v_obtenido text;
begin
  begin
    execute p_sql;
    get diagnostics v_filas = row_count;
    v_obtenido := case when v_filas > 0 then 'ok' else 'sin_filas' end;
  exception when others then
    v_obtenido := case
      when sqlstate = 'P0001' and sqlerrm like 'ultimo_administrador%' then 'ultimo_administrador'
      when sqlstate = '42501' then 'denegado'
      when sqlstate = '40001' then 'serializacion'
      else 'error ' || sqlstate || ': ' || sqlerrm
    end;
  end;
  if p_anotar then
    perform public.anotar(p_caso, v_obtenido = p_espera,
      format('esperado %s, obtenido %s (current_user=%s, session_user=%s)',
             p_espera, v_obtenido, current_user, session_user));
  end if;
  return v_obtenido = p_espera;
end;
$$;
grant execute on function public.intentar(text, text, text, boolean) to public;

-- Comprobación de estado (como postgres)
create function public.admins_activos(p_liga uuid) returns bigint
language sql security definer set search_path = public as $$
  select count(*) from public.miembros_liga where liga_id = p_liga and rol = 'Administrador' and activo;
$$;
grant execute on function public.admins_activos(uuid) to public;

-- ---------------------------------------------------------------------
-- Datos
-- LIB = LIBAVIME (…a001), A y B = dos ligas cualesquiera
-- a1, a2: Administradores de A · p1: Planilla de A · c1: Consulta de A
-- b1: único Administrador de B · m1: único Administrador de LIBAVIME en
-- miembros_liga · lib1: Administrador SOLO en admin_usuarios · x: nuevo
-- ---------------------------------------------------------------------
insert into public.ligas (id, slug) values
  ('00000000-0000-0000-0000-00000000a001', 'libavime'),
  ('00000000-0000-0000-0000-0000000000aa', 'liga-a'),
  ('00000000-0000-0000-0000-0000000000bb', 'liga-b');
insert into auth.users (id, email) values
  ('11111111-0000-0000-0000-000000000001', 'a1@local'),
  ('11111111-0000-0000-0000-000000000002', 'a2@local'),
  ('11111111-0000-0000-0000-000000000003', 'p1@local'),
  ('11111111-0000-0000-0000-000000000004', 'c1@local'),
  ('11111111-0000-0000-0000-000000000005', 'b1@local'),
  ('11111111-0000-0000-0000-000000000006', 'm1@local'),
  ('11111111-0000-0000-0000-000000000007', 'lib1@local'),
  ('11111111-0000-0000-0000-000000000008', 'x@local');
insert into public.miembros_liga (liga_id, usuario_id, rol, puede_planilla) values
  ('00000000-0000-0000-0000-0000000000aa', '11111111-0000-0000-0000-000000000001', 'Administrador', true),
  ('00000000-0000-0000-0000-0000000000aa', '11111111-0000-0000-0000-000000000002', 'Administrador', true),
  ('00000000-0000-0000-0000-0000000000aa', '11111111-0000-0000-0000-000000000003', 'Planilla', true),
  ('00000000-0000-0000-0000-0000000000aa', '11111111-0000-0000-0000-000000000004', 'Consulta', false),
  ('00000000-0000-0000-0000-0000000000bb', '11111111-0000-0000-0000-000000000005', 'Administrador', true),
  ('00000000-0000-0000-0000-00000000a001', '11111111-0000-0000-0000-000000000006', 'Administrador', true);
insert into public.admin_usuarios (id, nombre, correo, rol, activo, puede_planilla) values
  ('11111111-0000-0000-0000-000000000007', 'Legado', 'lib1@local', 'Administrador', true, true);

\set A '''00000000-0000-0000-0000-0000000000aa'''
\set B '''00000000-0000-0000-0000-0000000000bb'''
\set LIB '''00000000-0000-0000-0000-00000000a001'''

-- =====================================================================
-- 1. Nadie con acceso por la API puede saltarse el trigger
-- =====================================================================
\connect - authenticator
set role authenticated;
select set_config('request.jwt.claims', '{"sub":"11111111-0000-0000-0000-000000000005"}', false); -- b1
-- El atacante activa la variable de mantenimiento en su propia sesión.
set quinteto.permitir_sin_administrador = 'on';
select public.intentar('C1 authenticated con la variable de mantenimiento no degrada al único admin de B',
  $$update public.miembros_liga set rol = 'Consulta'
    where liga_id = '00000000-0000-0000-0000-0000000000bb' and usuario_id = '11111111-0000-0000-0000-000000000005'$$,
  'ultimo_administrador');
select public.intentar('C1b ni lo borra',
  $$delete from public.miembros_liga
    where liga_id = '00000000-0000-0000-0000-0000000000bb' and usuario_id = '11111111-0000-0000-0000-000000000005'$$,
  'ultimo_administrador');

reset role;
set role service_role;
set quinteto.permitir_sin_administrador = 'on';
select public.intentar('C2 service_role (la API) con la variable de mantenimiento tampoco',
  $$update public.miembros_liga set activo = false
    where liga_id = '00000000-0000-0000-0000-0000000000bb' and usuario_id = '11111111-0000-0000-0000-000000000005'$$,
  'ultimo_administrador');
reset quinteto.permitir_sin_administrador;

reset role;
set role authenticated;
select set_config('request.jwt.claims', '{"sub":"11111111-0000-0000-0000-000000000001"}', false); -- a1
select public.intentar('C3 admin de A no modifica miembros de B',
  $$update public.miembros_liga set rol = 'Consulta' where liga_id = '00000000-0000-0000-0000-0000000000bb'$$,
  'sin_filas');
select public.intentar('C4 admin de A no mueve a un admin de A hacia la liga B',
  $$update public.miembros_liga set liga_id = '00000000-0000-0000-0000-0000000000bb'
    where liga_id = '00000000-0000-0000-0000-0000000000aa' and usuario_id = '11111111-0000-0000-0000-000000000002'$$,
  'denegado');

select set_config('request.jwt.claims', '{"sub":"11111111-0000-0000-0000-000000000003"}', false); -- p1
select public.intentar('C5 Planilla no se hace Administrador',
  $$update public.miembros_liga set rol = 'Administrador'
    where liga_id = '00000000-0000-0000-0000-0000000000aa' and usuario_id = '11111111-0000-0000-0000-000000000003'$$,
  'sin_filas');

select set_config('request.jwt.claims', '{"sub":"11111111-0000-0000-0000-000000000004"}', false); -- c1
select public.intentar('C6 Consulta no agrega administradores',
  $$insert into public.miembros_liga (liga_id, usuario_id, rol)
    values ('00000000-0000-0000-0000-0000000000aa', '11111111-0000-0000-0000-000000000008', 'Administrador')$$,
  'denegado');
select public.intentar('G4c Consulta no se cambia su propio rol a Administrador',
  $$update public.miembros_liga set rol = 'Administrador'
    where liga_id = '00000000-0000-0000-0000-0000000000aa' and usuario_id = '11111111-0000-0000-0000-000000000004'$$,
  'sin_filas');

reset role;
set role anon;
select public.intentar('C7 anon no escribe en miembros_liga',
  $$delete from public.miembros_liga$$, 'denegado');
reset role;
-- Comprobación de G4c como service_role (BYPASSRLS, ve todas las filas): c1 sigue Consulta y A conserva sus 2 administradores
set role service_role;
select public.anotar('G4c …y no cambia nada (c1 sigue Consulta; siguen 2 admins en A)',
  (select rol from public.miembros_liga where liga_id = '00000000-0000-0000-0000-0000000000aa'
     and usuario_id = '11111111-0000-0000-0000-000000000004') = 'Consulta'
  and public.admins_activos('00000000-0000-0000-0000-0000000000aa') = 2,
  'rol c1=' || coalesce((select rol from public.miembros_liga where liga_id = '00000000-0000-0000-0000-0000000000aa'
     and usuario_id = '11111111-0000-0000-0000-000000000004'), '(sin fila)')
  || ', admins=' || public.admins_activos('00000000-0000-0000-0000-0000000000aa'));
reset role;

-- =====================================================================
-- 2. Operaciones legítimas y bloqueos (como admin de A, vía API REST)
-- =====================================================================
set role authenticated;
select set_config('request.jwt.claims', '{"sub":"11111111-0000-0000-0000-000000000001"}', false); -- a1
select public.intentar('L1 agregar un administrador',
  $$insert into public.miembros_liga (liga_id, usuario_id, rol, puede_planilla)
    values ('00000000-0000-0000-0000-0000000000aa', '11111111-0000-0000-0000-000000000008', 'Administrador', true)$$,
  'ok');
select public.intentar('L2 quitar un administrador cuando quedan otros',
  $$delete from public.miembros_liga
    where liga_id = '00000000-0000-0000-0000-0000000000aa' and usuario_id = '11111111-0000-0000-0000-000000000008'$$,
  'ok');
select public.intentar('L3 una sola sentencia que degrada a todos los admins de A se rechaza',
  $$update public.miembros_liga set rol = 'Consulta'
    where liga_id = '00000000-0000-0000-0000-0000000000aa' and rol = 'Administrador'$$,
  'ultimo_administrador');
select public.anotar('L3b …y no cambia nada (siguen 2 admins en A)', public.admins_activos(:A) = 2,
  'admins=' || public.admins_activos(:A));
select public.intentar('L4 degradar a a2 cuando queda a1',
  $$update public.miembros_liga set rol = 'Consulta'
    where liga_id = '00000000-0000-0000-0000-0000000000aa' and usuario_id = '11111111-0000-0000-0000-000000000002'$$,
  'ok');
select public.intentar('L5 a1, ya único admin, no se degrada',
  $$update public.miembros_liga set rol = 'Planilla'
    where liga_id = '00000000-0000-0000-0000-0000000000aa' and usuario_id = '11111111-0000-0000-0000-000000000001'$$,
  'ultimo_administrador');
select public.intentar('L6 ni se desactiva',
  $$update public.miembros_liga set activo = false
    where liga_id = '00000000-0000-0000-0000-0000000000aa' and usuario_id = '11111111-0000-0000-0000-000000000001'$$,
  'ultimo_administrador');
select public.intentar('L7 ni se borra',
  $$delete from public.miembros_liga
    where liga_id = '00000000-0000-0000-0000-0000000000aa' and usuario_id = '11111111-0000-0000-0000-000000000001'$$,
  'ultimo_administrador');
select public.intentar('L8 sí puede cambiar datos que no afectan al rol (nombre)',
  $$update public.miembros_liga set nombre = 'A1'
    where liga_id = '00000000-0000-0000-0000-0000000000aa' and usuario_id = '11111111-0000-0000-0000-000000000001'$$,
  'ok');
select public.intentar('L9 volver a hacer Administrador a a2',
  $$update public.miembros_liga set rol = 'Administrador'
    where liga_id = '00000000-0000-0000-0000-0000000000aa' and usuario_id = '11111111-0000-0000-0000-000000000002'$$,
  'ok');
select public.intentar('L10 desactivar a a2 cuando queda a1',
  $$update public.miembros_liga set activo = false
    where liga_id = '00000000-0000-0000-0000-0000000000aa' and usuario_id = '11111111-0000-0000-0000-000000000002'$$,
  'ok');
select public.intentar('L11 reactivar a a2 (reactivación explícita)',
  $$update public.miembros_liga set activo = true
    where liga_id = '00000000-0000-0000-0000-0000000000aa' and usuario_id = '11111111-0000-0000-0000-000000000002'$$,
  'ok');

select set_config('request.jwt.claims', '{"sub":"11111111-0000-0000-0000-000000000005"}', false); -- b1
select public.intentar('L12 ligas independientes: b1 cambia su nombre en B mientras A tiene sus admins',
  $$update public.miembros_liga set nombre = 'B1'
    where liga_id = '00000000-0000-0000-0000-0000000000bb' and usuario_id = '11111111-0000-0000-0000-000000000005'$$,
  'ok');

select set_config('request.jwt.claims', '{"sub":"11111111-0000-0000-0000-000000000007"}', false); -- lib1
select public.intentar('L13 LIBAVIME: el admin heredado (solo admin_usuarios) no deja a LIBAVIME sin admin en miembros_liga',
  $$delete from public.miembros_liga
    where liga_id = '00000000-0000-0000-0000-00000000a001' and usuario_id = '11111111-0000-0000-0000-000000000006'$$,
  'ultimo_administrador');
reset role;

-- =====================================================================
-- 3. Mantenimiento y cascadas (consola: session_user = postgres)
-- =====================================================================
\connect - postgres
select public.intentar('M1 postgres sin la variable tampoco borra al único admin de LIBAVIME',
  $$delete from public.miembros_liga
    where liga_id = '00000000-0000-0000-0000-00000000a001' and usuario_id = '11111111-0000-0000-0000-000000000006'$$,
  'ultimo_administrador');

begin;
select set_config('quinteto.permitir_sin_administrador', 'on', true);
select public.intentar('M2', $$delete from public.miembros_liga
    where liga_id = '00000000-0000-0000-0000-00000000a001' and usuario_id = '11111111-0000-0000-0000-000000000006'$$,
  'ok', false) as m2 \gset
rollback;
select public.anotar('M2 postgres con la variable local en una transacción sí puede (y se deshizo)', :'m2'::boolean
  and public.admins_activos(:LIB) = 1, 'admins LIB=' || public.admins_activos(:LIB));
select public.intentar('M3 la variable local no sobrevive a la transacción',
  $$delete from public.miembros_liga
    where liga_id = '00000000-0000-0000-0000-00000000a001' and usuario_id = '11111111-0000-0000-0000-000000000006'$$,
  'ultimo_administrador');

select public.intentar('K1 borrar la liga B arrastra a su único admin (cascada)',
  $$delete from public.ligas where id = '00000000-0000-0000-0000-0000000000bb'$$, 'ok');
select public.anotar('K1b …y no quedan miembros de B',
  (select count(*) from public.miembros_liga where liga_id = :B) = 0);
select public.intentar('K2 borrar la cuenta del único admin de LIBAVIME (cascada desde auth.users)',
  $$delete from auth.users where id = '11111111-0000-0000-0000-000000000006'$$, 'ok');

-- Estado para la prueba de concurrencia: A con a1 y a2 administradores
select public.anotar('Estado final: A con 2 admins activos', public.admins_activos(:A) = 2,
  'admins=' || public.admins_activos(:A));

-- =====================================================================
-- Resumen
-- =====================================================================
\pset footer off
select n, case when ok then 'OK' else 'FALLA' end as resultado, caso, detalle
from public.prueba_resultados order by n;
