-- =====================================================================
-- Esquema mínimo para probar la migración 007 en un PostgreSQL LOCAL y
-- desechable (ver LEEME.md). Nunca se ejecuta contra Supabase.
--
-- Reproduce lo que importa de Supabase:
--   * roles anon, authenticated y service_role (BYPASSRLS), y la conexión
--     authenticator (NOINHERIT) que PostgREST usa para cambiar de rol
--     con SET ROLE: así session_user es authenticator, como en la API real;
--   * auth.users y auth.uid() leyendo request.jwt.claims, como Supabase.
-- Y copia literal de las migraciones del repositorio:
--   * admin_usuarios, es_administrador()           (001_esquema_base.sql)
--   * administradores_plataforma, miembros_liga, es_admin_plataforma(),
--     es_miembro_liga(), es_admin_liga(), permisos y políticas de
--     miembros_liga                                 (002_multiliga.sql)
-- ligas se reduce a las columnas que usan las funciones y el trigger.
-- Si cambian esas migraciones, actualizar esta copia.
-- =====================================================================

\set ON_ERROR_STOP on

-- Roles de Supabase
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create role authenticator login noinherit;
grant anon, authenticated, service_role to authenticator;

-- Auth mínimo
create schema auth;
grant usage on schema auth to anon, authenticated, service_role;
create table auth.users (id uuid primary key, email text);
create or replace function auth.uid() returns uuid language sql stable as $$
  select coalesce(
    nullif(current_setting('request.jwt.claim.sub', true), ''),
    (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')
  )::uuid;
$$;
grant execute on function auth.uid() to anon, authenticated, service_role;
grant usage on schema public to anon, authenticated, service_role;

-- ligas (reducida)
create table public.ligas (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  estado text not null default 'activa' check (estado in ('activa', 'pendiente', 'suspendida'))
);

-- 001: admin_usuarios y es_administrador()
create table public.admin_usuarios (
  id uuid primary key references auth.users (id) on delete cascade,
  nombre text not null,
  correo text not null,
  rol text not null default 'Consulta',
  activo boolean not null default true,
  created_at timestamptz not null default now(),
  puede_planilla boolean not null default false
);
create or replace function public.es_administrador()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.admin_usuarios
    where id = auth.uid() and rol = 'Administrador' and activo = true
  );
$$;
alter table public.admin_usuarios enable row level security;

-- 002: tablas de la plataforma
create table public.administradores_plataforma (
  usuario_id uuid primary key references auth.users (id) on delete cascade,
  creado_en timestamptz not null default now()
);
create table public.miembros_liga (
  liga_id uuid not null references public.ligas (id) on delete cascade,
  usuario_id uuid not null references auth.users (id) on delete cascade,
  rol text not null default 'Consulta'
    check (rol in ('Administrador', 'Planilla', 'Consulta')),
  puede_planilla boolean not null default false,
  activo boolean not null default true,
  nombre text,
  correo text,
  creado_en timestamptz not null default now(),
  primary key (liga_id, usuario_id)
);

-- 002: funciones de permisos
create or replace function public.es_admin_plataforma()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.administradores_plataforma where usuario_id = auth.uid());
$$;
create or replace function public.es_miembro_liga(p_liga uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.es_admin_plataforma()
    or exists (
      select 1 from public.miembros_liga
      where liga_id = p_liga and usuario_id = auth.uid() and activo
    )
    or (p_liga = '00000000-0000-0000-0000-00000000a001' and exists (
      select 1 from public.admin_usuarios where id = auth.uid() and activo
    ));
$$;
create or replace function public.es_admin_liga(p_liga uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.es_admin_plataforma()
    or exists (
      select 1 from public.miembros_liga
      where liga_id = p_liga and usuario_id = auth.uid() and activo and rol = 'Administrador'
    )
    or (p_liga = '00000000-0000-0000-0000-00000000a001' and public.es_administrador());
$$;

-- 002: permisos y políticas de las tablas de la plataforma
grant select on public.ligas to anon, authenticated;
grant select, insert, update, delete on public.miembros_liga to authenticated;
grant select on public.administradores_plataforma to authenticated;
grant all on public.ligas, public.miembros_liga, public.administradores_plataforma to service_role;
alter table public.ligas enable row level security;
alter table public.miembros_liga enable row level security;
alter table public.administradores_plataforma enable row level security;

create policy ligas_lectura on public.ligas for select
  using (estado = 'activa' or public.es_miembro_liga(id));

create policy miembros_lectura on public.miembros_liga for select to authenticated
  using (usuario_id = auth.uid() or public.es_admin_liga(liga_id));
create policy miembros_insertar on public.miembros_liga for insert to authenticated
  with check (public.es_admin_liga(liga_id));
create policy miembros_actualizar on public.miembros_liga for update to authenticated
  using (public.es_admin_liga(liga_id)) with check (public.es_admin_liga(liga_id));
create policy miembros_borrar on public.miembros_liga for delete to authenticated
  using (public.es_admin_liga(liga_id));

create policy plataforma_lectura on public.administradores_plataforma for select to authenticated
  using (usuario_id = auth.uid());
