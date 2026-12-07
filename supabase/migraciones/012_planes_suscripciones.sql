-- =====================================================================
-- Quinteto Pro · 012 · Planes y suscripciones (fase B de la especificación
-- v1.2; allí figura como "008_planes_suscripciones").
--
-- Modo observación: crea el catálogo, la suscripción de cada liga, la
-- columna "activo" y las funciones de consulta (consumo, estado, resumen).
-- NO bloquea nada: los límites y el solo lectura llegan en la fase C.
--
-- Decisiones aplicadas: 2 (contar solo activos), 6 (LIBAVIME en Liga Pro de
-- cortesía), 9 (Consulta no consume cupo), 1 (funciones de Free Trial).
-- Ensayo en PRUEBAS autorizado por EMMI el 2026-12-07.
-- No aplicar en producción sin una autorización expresa posterior.
-- Reversión: supabase/migraciones/012_planes_suscripciones_revertir.sql
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- Fecha de hoy en Santo Domingo: única fuente de "hoy"
-- ---------------------------------------------------------------------
create or replace function public.hoy_rd()
returns date
language sql
stable
set search_path = pg_catalog
as $$ select (now() at time zone 'America/Santo_Domingo')::date $$;

-- ---------------------------------------------------------------------
-- Catálogo de planes (editable por la plataforma)
-- ---------------------------------------------------------------------
create table if not exists public.planes (
  codigo text primary key,
  nombre text not null,
  precio_mensual_dop numeric(10,2) not null default 0,
  precio_anual_dop numeric(10,2),
  dias_prueba integer,
  max_equipos integer,          -- null = ilimitado
  max_jugadores integer,
  max_administradores integer,
  max_anotadores integer,
  max_entrenadores integer,
  max_almacenamiento_mb integer,
  funciones text[] not null default '{}',
  activo boolean not null default true,
  orden integer not null default 0,
  actualizado_en timestamptz not null default now(),
  constraint planes_codigo_check check (codigo ~ '^[a-z_]+$'),
  constraint planes_precios_check check (precio_mensual_dop >= 0 and (precio_anual_dop is null or precio_anual_dop >= 0))
);

insert into public.planes (codigo, nombre, precio_mensual_dop, precio_anual_dop, dias_prueba,
  max_equipos, max_jugadores, max_administradores, max_anotadores, max_entrenadores,
  max_almacenamiento_mb, funciones, orden) values
  ('free_trial', 'Free Trial', 0, null, 30, 4, 60, 1, 1, 0, 250,
    array['pdf_basico'], 1),
  ('basico', 'Quinteto Básico', 1000, 9600, null, 8, 120, 2, 2, 0, 500,
    array['pdf_basico'], 2),
  ('liga', 'Quinteto Liga', 1500, 14400, null, 16, 300, 3, 5, 0, 2048,
    array['pdf_basico', 'estadisticas_avanzadas', 'instagram'], 3),
  ('liga_pro', 'Quinteto Liga Pro', 2000, 19200, null, null, null, 5, 10, null, 10240,
    array['pdf_basico', 'estadisticas_avanzadas', 'instagram', 'entrenadores', 'tesoreria', 'dominio_propio'], 4)
on conflict (codigo) do nothing;

alter table public.planes enable row level security;
drop policy if exists planes_lectura on public.planes;
create policy planes_lectura on public.planes
  for select to anon, authenticated using (activo or public.es_admin_plataforma());
drop policy if exists planes_plataforma on public.planes;
create policy planes_plataforma on public.planes
  for all to authenticated using (public.es_admin_plataforma()) with check (public.es_admin_plataforma());

-- ---------------------------------------------------------------------
-- Suscripción vigente de cada liga (una por liga)
-- ---------------------------------------------------------------------
create table if not exists public.suscripciones (
  liga_id uuid primary key references public.ligas(id) on delete cascade,
  plan_codigo text not null references public.planes(codigo),
  ciclo text not null,
  inicio_el date not null default public.hoy_rd(),
  vence_el date,
  cancelada_en timestamptz,
  actualizado_en timestamptz not null default now(),
  constraint suscripciones_ciclo_check check (ciclo in ('prueba', 'mensual', 'anual', 'cortesia')),
  constraint suscripciones_vence_check check ((ciclo = 'cortesia') = (vence_el is null))
);

alter table public.suscripciones enable row level security;
drop policy if exists suscripciones_lectura on public.suscripciones;
create policy suscripciones_lectura on public.suscripciones
  for select to authenticated using (public.es_admin_liga(liga_id));
-- Escritura: solo funciones de plataforma (fase D). Nadie escribe directo.

-- Suscripción inicial de las ligas existentes.
insert into public.suscripciones (liga_id, plan_codigo, ciclo, inicio_el, vence_el)
select '00000000-0000-0000-0000-00000000a001', 'liga_pro', 'cortesia', public.hoy_rd(), null
where exists (select 1 from public.ligas where id = '00000000-0000-0000-0000-00000000a001')
on conflict (liga_id) do nothing;

insert into public.suscripciones (liga_id, plan_codigo, ciclo, inicio_el, vence_el)
select l.id, 'free_trial', 'prueba', public.hoy_rd(), public.hoy_rd() + 30
from public.ligas l
where l.id <> '00000000-0000-0000-0000-00000000a001'
on conflict (liga_id) do nothing;

-- Toda liga nueva nace con Free Trial de 30 días (también al aprobar una
-- solicitud, que inserta la liga).
create or replace function public.crear_suscripcion_inicial()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  insert into public.suscripciones (liga_id, plan_codigo, ciclo, inicio_el, vence_el)
  values (new.id, 'free_trial', 'prueba', public.hoy_rd(),
          public.hoy_rd() + coalesce((select dias_prueba from public.planes where codigo = 'free_trial'), 30))
  on conflict (liga_id) do nothing;
  return new;
end;
$$;
revoke all on function public.crear_suscripcion_inicial() from public, anon, authenticated;

drop trigger if exists crear_suscripcion_inicial on public.ligas;
create trigger crear_suscripcion_inicial
  after insert on public.ligas
  for each row execute function public.crear_suscripcion_inicial();

-- ---------------------------------------------------------------------
-- Configuración de la plataforma (datos de pago, días de gracia)
-- ---------------------------------------------------------------------
create table if not exists public.plataforma_configuracion (
  clave text primary key,
  datos jsonb not null default '{}'::jsonb,
  actualizado_en timestamptz not null default now()
);
alter table public.plataforma_configuracion enable row level security;
drop policy if exists plataforma_configuracion_plataforma on public.plataforma_configuracion;
create policy plataforma_configuracion_plataforma on public.plataforma_configuracion
  for all to authenticated using (public.es_admin_plataforma()) with check (public.es_admin_plataforma());

insert into public.plataforma_configuracion (clave, datos) values
  ('dias_gracia', '7'::jsonb),
  ('datos_pago', '{"cuentas": [], "instrucciones": "", "whatsapp": ""}'::jsonb)
on conflict (clave) do nothing;

-- Los administradores de cualquier liga pueden leer los datos de pago.
create or replace function public.datos_pago()
returns jsonb
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select case
    when auth.uid() is not null and (
      public.es_admin_plataforma()
      or exists (select 1 from public.miembros_liga
                 where usuario_id = auth.uid() and activo and rol = 'Administrador')
      or public.es_administrador()
    )
    then (select datos from public.plataforma_configuracion where clave = 'datos_pago')
    else null
  end;
$$;
revoke all on function public.datos_pago() from public, anon;
grant execute on function public.datos_pago() to authenticated;

-- ---------------------------------------------------------------------
-- Auditoría (inmutable) y notificaciones (se usan desde las fases D y F)
-- ---------------------------------------------------------------------
create table if not exists public.auditoria (
  id bigserial primary key,
  ocurrido_en timestamptz not null default now(),
  actor_id uuid,
  actor_correo text,
  liga_id uuid,
  accion text not null,
  entidad text,
  entidad_id text,
  antes jsonb,
  despues jsonb,
  origen text
);
alter table public.auditoria enable row level security;
drop policy if exists auditoria_lectura on public.auditoria;
create policy auditoria_lectura on public.auditoria
  for select to authenticated using (public.es_admin_plataforma());
revoke insert, update, delete, truncate on public.auditoria from anon, authenticated;

create table if not exists public.notificaciones (
  id bigserial primary key,
  liga_id uuid not null references public.ligas(id) on delete cascade,
  tipo text not null,
  canal text not null default 'panel',
  clave_periodo text not null,
  creada_en timestamptz not null default now(),
  leida_en timestamptz,
  constraint notificaciones_canal_check check (canal in ('panel', 'correo', 'whatsapp')),
  constraint notificaciones_unica unique (liga_id, tipo, clave_periodo)
);
alter table public.notificaciones enable row level security;
drop policy if exists notificaciones_lectura on public.notificaciones;
create policy notificaciones_lectura on public.notificaciones
  for select to authenticated using (public.es_admin_liga(liga_id));

-- ---------------------------------------------------------------------
-- Cambios en tablas existentes
-- ---------------------------------------------------------------------
alter table public.equipos add column if not exists activo boolean not null default true;
alter table public.jugadores add column if not exists activo boolean not null default true;
alter table public.solicitudes_liga add column if not exists plan_deseado text;
alter table public.solicitudes_liga drop constraint if exists solicitudes_liga_plan_deseado_check;
alter table public.solicitudes_liga add constraint solicitudes_liga_plan_deseado_check
  check (plan_deseado is null or plan_deseado in ('free_trial', 'basico', 'liga', 'liga_pro'));

-- ---------------------------------------------------------------------
-- Funciones de consulta (sin efectos)
-- ---------------------------------------------------------------------
create or replace function public.plan_de_liga(p_liga uuid)
returns public.planes
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select p.* from public.planes p
  where p.codigo = coalesce(
    (select s.plan_codigo from public.suscripciones s where s.liga_id = p_liga),
    'free_trial');
$$;

create or replace function public.estado_suscripcion(p_liga uuid)
returns text
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $$
declare
  s public.suscripciones;
  v_hoy date := public.hoy_rd();
  v_gracia integer := coalesce((select (datos #>> '{}')::integer from public.plataforma_configuracion where clave = 'dias_gracia'), 7);
begin
  select * into s from public.suscripciones where liga_id = p_liga;
  if not found then
    return 'prueba';
  end if;
  if s.ciclo = 'cortesia' then
    return 'cortesia';
  end if;
  if v_hoy <= s.vence_el then
    return case when s.ciclo = 'prueba' then 'prueba' else 'activa' end;
  end if;
  if s.cancelada_en is null and v_hoy <= s.vence_el + v_gracia then
    return 'gracia';
  end if;
  return 'solo_lectura';
end;
$$;

-- Uso de cada recurso. Consulta no cuenta (Decisión 9); los administradores
-- que además anotan no cuentan como anotadores.
create or replace function public.consumo_liga(p_liga uuid)
returns jsonb
language sql
stable
security definer
set search_path = pg_catalog, public, storage
as $$
  select jsonb_build_object(
    'equipos', (select count(*) from public.equipos where liga_id = p_liga and activo),
    'jugadores', (select count(*) from public.jugadores where liga_id = p_liga and activo),
    'administradores', (select count(*) from public.miembros_liga
                        where liga_id = p_liga and activo and rol = 'Administrador'),
    'anotadores', (select count(*) from public.miembros_liga
                   where liga_id = p_liga and activo
                     and (rol = 'Planilla' or (rol = 'Consulta' and puede_planilla))),
    'entrenadores', 0,
    'consulta', (select count(*) from public.miembros_liga
                 where liga_id = p_liga and activo and rol = 'Consulta' and not puede_planilla),
    'almacenamiento_mb', round(coalesce((
      select sum(coalesce((o.metadata->>'size')::bigint, 0))
      from storage.objects o
      where o.bucket_id in ('Equipos', 'Jugadores', 'jugadores', 'Ligas', 'libavime-disenos')
        and coalesce(public.liga_de_archivo(o.name),
                     case when o.bucket_id <> 'Ligas' then '00000000-0000-0000-0000-00000000a001'::uuid end) = p_liga
    ), 0) / 1048576.0, 1)
  );
$$;

-- Resumen para "Mi plan" (solo miembros de esa liga o la plataforma).
create or replace function public.resumen_plan(p_liga uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $$
declare
  p public.planes;
  s public.suscripciones;
begin
  if not (public.es_admin_plataforma() or public.es_miembro_liga(p_liga) or public.es_admin_liga(p_liga)) then
    raise exception 'Sin permiso' using errcode = '42501';
  end if;
  p := public.plan_de_liga(p_liga);
  select * into s from public.suscripciones where liga_id = p_liga;
  return jsonb_build_object(
    'plan', to_jsonb(p),
    'ciclo', s.ciclo,
    'inicio_el', s.inicio_el,
    'vence_el', s.vence_el,
    'cancelada_en', s.cancelada_en,
    'estado', public.estado_suscripcion(p_liga),
    'hoy', public.hoy_rd(),
    'dias_gracia', coalesce((select (datos #>> '{}')::integer from public.plataforma_configuracion where clave = 'dias_gracia'), 7),
    'consumo', public.consumo_liga(p_liga)
  );
end;
$$;

-- Una fila por liga para el panel de la plataforma.
create or replace function public.resumen_plataforma()
returns table (
  liga_id uuid, slug text, nombre text, estado_liga text,
  plan_codigo text, plan_nombre text, ciclo text, vence_el date,
  estado_suscripcion text, consumo jsonb, limites jsonb
)
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $$
begin
  if not public.es_admin_plataforma() then
    raise exception 'Sin permiso' using errcode = '42501';
  end if;
  return query
  select l.id, l.slug, l.nombre, l.estado,
         p.codigo, p.nombre, s.ciclo, s.vence_el,
         public.estado_suscripcion(l.id), public.consumo_liga(l.id),
         jsonb_build_object('equipos', p.max_equipos, 'jugadores', p.max_jugadores,
           'administradores', p.max_administradores, 'anotadores', p.max_anotadores,
           'entrenadores', p.max_entrenadores, 'almacenamiento_mb', p.max_almacenamiento_mb)
  from public.ligas l
  left join public.suscripciones s on s.liga_id = l.id
  left join public.planes p on p.codigo = coalesce(s.plan_codigo, 'free_trial')
  order by l.creada_en;
end;
$$;

-- plan_de_liga, estado_suscripcion y consumo_liga son internas: se exponen
-- solo a través de resumen_plan (miembros) y resumen_plataforma (plataforma).
revoke all on function public.plan_de_liga(uuid) from public, anon, authenticated;
revoke all on function public.estado_suscripcion(uuid) from public, anon, authenticated;
revoke all on function public.consumo_liga(uuid) from public, anon, authenticated;
revoke all on function public.resumen_plan(uuid) from public, anon;
revoke all on function public.resumen_plataforma() from public, anon;
grant execute on function public.resumen_plan(uuid) to authenticated;
grant execute on function public.resumen_plataforma() to authenticated;

-- ---------------------------------------------------------------------
-- Privilegios de tabla: desde la 009 no se conceden por defecto. La RLS de
-- cada tabla decide qué filas ve o cambia cada quien.
-- ---------------------------------------------------------------------
grant select on public.planes to anon, authenticated;
grant insert, update, delete on public.planes to authenticated;          -- RLS: solo plataforma
grant select on public.suscripciones to authenticated;                    -- RLS: admins de la liga
grant select, insert, update on public.plataforma_configuracion to authenticated; -- RLS: solo plataforma
grant select on public.auditoria to authenticated;                        -- RLS: solo plataforma
grant select on public.notificaciones to authenticated;                   -- RLS: admins de la liga
grant all on public.planes, public.suscripciones, public.plataforma_configuracion,
  public.auditoria, public.notificaciones to service_role;
grant usage, select on sequence public.auditoria_id_seq, public.notificaciones_id_seq to service_role;

commit;
