-- =====================================================================
-- Quinteto Pro · Reversión de la 013 (motor de límites)
-- Quita triggers, política de cupo y funciones nuevas, y deja la guardia de
-- escritura y la de Storage como en la 010. No toca datos.
-- =====================================================================

begin;

drop policy if exists liga_storage_cupo on storage.objects;
drop function if exists public.cabe_archivo(text, text);

drop trigger if exists zzz_limitar_por_plan on public.equipos;
drop trigger if exists zzz_limitar_por_plan on public.jugadores;
drop trigger if exists zzz_limitar_por_plan on public.miembros_liga;
drop function if exists public.limitar_por_plan();
drop function if exists public.recurso_de_miembro(text, boolean, boolean);
drop function if exists public.verificar_limite(uuid, text);

drop function if exists public.funcion_habilitada(uuid, text);
drop function if exists public.funciones_liga(uuid);
drop function if exists public.liga_puede_escribir(uuid);

-- Como en la 010
create or replace function public.validar_liga_activa_para_escritura(p_liga uuid)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_estado text;
begin
  if p_liga is null then
    raise exception using errcode = 'P0001', message = 'liga_no_activa: falta liga_id';
  end if;

  select l.estado into v_estado
  from public.ligas as l
  where l.id = p_liga
  for share;

  if not found or v_estado is distinct from 'activa' then
    raise exception using
      errcode = 'P0001',
      message = pg_catalog.format(
        'liga_no_activa: liga_id=%s estado=%s',
        p_liga,
        coalesce(v_estado, 'inexistente')
      );
  end if;
end;
$$;
revoke all on function public.validar_liga_activa_para_escritura(uuid)
  from public, anon, authenticated, service_role;

create or replace function public.es_admin_liga_activa(p_liga uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select exists (
    select 1
    from public.ligas as l
    where l.id = p_liga and l.estado = 'activa'
  ) and public.es_admin_liga(p_liga);
$$;
revoke all on function public.es_admin_liga_activa(uuid)
  from public, anon, authenticated, service_role;

-- Los permisos de service_role sobre consumo_liga, plan_de_liga y
-- estado_suscripcion se dejan: puede que ya los tuviera antes de la 013.

commit;
