-- =====================================================================
-- Quinteto Pro · 018 · Calendario de actividades del año por liga
--
-- Requiere 010 a 017. Ensayo solo en PRUEBAS; en producción solo con
-- autorización expresa de EMMI.
--
-- Decisiones de EMMI (2026-12-09):
-- - Cada actividad es pública o solo para miembros de la liga.
-- - Se muestra dentro de "Calendario" (pestaña "Actividades del año").
-- - Los amistosos son actividades (rival y resultado en texto); no cuentan
--   en estadísticas ni en la clasificación.
-- - Disponible en todos los planes.
-- Escriben solo los administradores de la liga (y la plataforma). La
-- guardia de la 010/013 bloquea la escritura en ligas suspendidas o en
-- solo lectura por vencimiento.
-- =====================================================================

begin;

create table if not exists public.actividades_liga (
  id bigserial primary key,
  liga_id uuid not null references public.ligas(id) on delete cascade,
  tipo text not null,
  titulo text not null,
  descripcion text,
  fecha_inicio date not null,
  fecha_fin date,
  hora time,
  lugar text,
  rival text,
  resultado text,
  publica boolean not null default true,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  constraint actividades_tipo_check check (tipo in (
    'aniversario', 'inauguracion', 'inicio_torneo', 'fin_torneo',
    'viaje_nacional', 'viaje_internacional', 'amistoso', 'otro')),
  constraint actividades_fechas_check check (fecha_fin is null or fecha_fin >= fecha_inicio),
  constraint actividades_textos_check check (
    char_length(btrim(titulo)) between 1 and 120
    and (descripcion is null or char_length(descripcion) <= 1000)
    and (lugar is null or char_length(lugar) <= 200)
    and (rival is null or char_length(rival) <= 120)
    and (resultado is null or char_length(resultado) <= 60))
);
create index if not exists actividades_liga_fecha_idx on public.actividades_liga (liga_id, fecha_inicio);

alter table public.actividades_liga enable row level security;

drop policy if exists actividades_lectura on public.actividades_liga;
create policy actividades_lectura on public.actividades_liga
  for select using (
    (publica and public.liga_visible(liga_id))
    or public.es_miembro_liga(liga_id));

drop policy if exists actividades_insertar on public.actividades_liga;
create policy actividades_insertar on public.actividades_liga
  for insert to authenticated with check (public.es_admin_liga(liga_id));
drop policy if exists actividades_actualizar on public.actividades_liga;
create policy actividades_actualizar on public.actividades_liga
  for update to authenticated using (public.es_admin_liga(liga_id)) with check (public.es_admin_liga(liga_id));
drop policy if exists actividades_borrar on public.actividades_liga;
create policy actividades_borrar on public.actividades_liga
  for delete to authenticated using (public.es_admin_liga(liga_id));

-- Fecha de actualización
create or replace function public.actividad_actualizada()
returns trigger
language plpgsql
set search_path = pg_catalog
as $$
begin
  new.actualizado_en := now();
  return new;
end;
$$;
drop trigger if exists actividad_actualizada on public.actividades_liga;
create trigger actividad_actualizada before update on public.actividades_liga
  for each row execute function public.actividad_actualizada();

-- Misma guardia que el resto de tablas de la liga (010; con la 013 también
-- bloquea la solo lectura por vencimiento).
drop trigger if exists zz_bloquear_escritura_liga_inactiva on public.actividades_liga;
create trigger zz_bloquear_escritura_liga_inactiva
  before insert or update or delete on public.actividades_liga
  for each row execute function public.bloquear_escritura_liga_inactiva();

-- Permisos explícitos (en producción las tablas nuevas reciben todo por
-- defecto; ver 017).
revoke all on table public.actividades_liga from public, anon, authenticated;
revoke all on sequence public.actividades_liga_id_seq from public, anon, authenticated;
grant select on public.actividades_liga to anon, authenticated;
grant insert, update, delete on public.actividades_liga to authenticated;   -- RLS: admins de la liga
grant usage on sequence public.actividades_liga_id_seq to authenticated;
grant all on public.actividades_liga to service_role;
grant usage, select on sequence public.actividades_liga_id_seq to service_role;
revoke all on function public.actividad_actualizada() from public, anon, authenticated;

commit;
