-- =====================================================================
-- Quinteto Pro · Reversión de la 015 (entrenadores)
-- ⚠️ Borra las membresías con rol Entrenador (no hay rol equivalente en la
-- 014) y la columna equipo_id. Deja funciones y políticas como en la 014.
-- =====================================================================

begin;

drop policy if exists entrenador_actualizar on public.jugadores;
drop trigger if exists limitar_columnas_entrenador on public.jugadores;
drop function if exists public.limitar_columnas_entrenador();

-- Storage como en la 010/013
create or replace function public.puede_administrar_archivo(bucket text, nombre text)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select case
    when bucket not in ('Equipos', 'Jugadores', 'jugadores', 'libavime-disenos', 'Ligas') then true
    when public.liga_de_archivo(nombre) is not null
      then public.es_admin_liga_activa(public.liga_de_archivo(nombre))
    when bucket = 'Ligas' then false
    else public.es_admin_liga_activa('00000000-0000-0000-0000-00000000a001'::uuid)
  end;
$$;
drop function if exists public.entrenador_puede_archivo(text, text);

-- Rol como en la 011
create or replace function public.mi_rol_en_liga(p_liga uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select case
    when public.es_admin_liga(p_liga) then 'Administrador'
    when public.puede_planilla_liga(p_liga) then 'Planilla'
    when public.es_miembro_liga(p_liga) then 'Consulta'
    else null
  end;
$$;

-- Límites y consumo como en la 013/012
create or replace function public.recurso_de_miembro(p_rol text, p_puede_planilla boolean, p_activo boolean)
returns text
language sql
immutable
set search_path = pg_catalog
as $$
  select case
    when not coalesce(p_activo, false) then null
    when p_rol = 'Administrador' then 'administradores'
    when p_rol = 'Planilla' or (p_rol = 'Consulta' and coalesce(p_puede_planilla, false)) then 'anotadores'
    else null
  end;
$$;
-- verificar_limite y consumo_liga de la 015 siguen siendo válidos sin
-- entrenadores (cuentan 0); no se tocan.

drop function if exists public.es_entrenador_de(uuid, text);
drop function if exists public.equipo_de_entrenador(uuid);

drop trigger if exists validar_equipo_entrenador on public.miembros_liga;
drop function if exists public.validar_equipo_entrenador();

delete from public.miembros_liga where rol = 'Entrenador';
alter table public.miembros_liga drop constraint if exists miembros_liga_entrenador_check;
alter table public.miembros_liga drop constraint if exists miembros_liga_rol_check;
alter table public.miembros_liga add constraint miembros_liga_rol_check
  check (rol in ('Administrador', 'Planilla', 'Consulta'));
drop index if exists public.miembros_liga_equipo_idx;
alter table public.miembros_liga drop column if exists equipo_id;

commit;
