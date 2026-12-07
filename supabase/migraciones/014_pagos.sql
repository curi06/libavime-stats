-- =====================================================================
-- Quinteto Pro · 014 · Cobros manuales (Fase D de la especificación v1.2)
--
-- Requiere 012 y 013. Ensayo solo en PRUEBAS; en producción solo con
-- autorización expresa de EMMI. Ningún cobro real antes de la Decisión 10.
--
-- - pagos: la liga registra (vía /api/pagos con llave de servicio) y EMMI
--   confirma, rechaza o anula con RPC que solo responden a la plataforma.
-- - Bucket privado "comprobantes" (5 MB; JPEG, PNG, WebP o PDF), sin
--   acceso directo desde el navegador: solo enlaces firmados del servidor.
-- - Decisión 12 = B: una liga en solo lectura (o que cambia de plan, o que
--   pasa de la prueba a un plan pagado) empieza su periodo el día de la
--   confirmación. La renovación del mismo plan estando activa o en gracia
--   continúa desde vence_el + 1 (no se regalan ni se pierden días).
-- - auditoria pasa a ser inmutable para todos los roles.
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- Tabla de pagos
-- ---------------------------------------------------------------------
create table if not exists public.pagos (
  id uuid primary key default gen_random_uuid(),
  liga_id uuid not null references public.ligas(id) on delete cascade,
  plan_codigo text not null references public.planes(codigo),
  ciclo text not null,
  monto_dop numeric(10,2) not null,            -- declarado por la liga (o por EMMI en un pago directo)
  monto_esperado_dop numeric(10,2) not null,   -- lo fija la base desde el catálogo
  monto_final_dop numeric(10,2),               -- lo fija EMMI al confirmar
  metodo text not null,
  referencia text,
  fecha_comprobante date not null,
  fecha_pago_validada date,
  comprobante_ruta text,
  estado text not null default 'pendiente',
  periodo_desde date,
  periodo_hasta date,
  registrado_por uuid,
  registrado_en timestamptz not null default now(),
  confirmado_por uuid,
  confirmado_en timestamptz,
  motivo_rechazo text,
  notas text,
  constraint pagos_ciclo_check check (ciclo in ('mensual', 'anual')),
  constraint pagos_estado_check check (estado in ('pendiente', 'confirmado', 'rechazado', 'anulado')),
  constraint pagos_metodo_check check (metodo in ('transferencia', 'deposito', 'efectivo', 'paypal', 'otro')),
  constraint pagos_monto_check check (monto_dop > 0 and (monto_final_dop is null or monto_final_dop >= 0)),
  constraint pagos_referencia_check check (referencia is null or char_length(referencia) <= 120),
  constraint pagos_notas_check check (notas is null or char_length(notas) <= 1000)
);
create index if not exists pagos_liga_idx on public.pagos (liga_id, registrado_en desc);
create index if not exists pagos_pendientes_idx on public.pagos (estado) where estado = 'pendiente';

alter table public.pagos enable row level security;
drop policy if exists pagos_lectura on public.pagos;
create policy pagos_lectura on public.pagos
  for select to authenticated using (public.es_admin_liga(liga_id));
-- Sin políticas de escritura: la liga registra por la API y EMMI por RPC.

-- Validaciones de un pago nuevo: plan pagado y activo, fecha no futura,
-- máximo 3 pendientes por liga y monto esperado calculado aquí.
create or replace function public.validar_pago_nuevo()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  p public.planes;
  v_pendientes integer;
begin
  select * into p from public.planes where codigo = new.plan_codigo;
  if not found or not p.activo or p.codigo = 'free_trial' then
    raise exception using errcode = 'P0001', message = 'PAGO_PLAN_NO_VALIDO';
  end if;
  new.monto_esperado_dop := case new.ciclo when 'anual' then p.precio_anual_dop else p.precio_mensual_dop end;
  if new.monto_esperado_dop is null then
    raise exception using errcode = 'P0001', message = 'PAGO_PLAN_NO_VALIDO';
  end if;
  if new.fecha_comprobante > public.hoy_rd() then
    raise exception using errcode = 'P0001', message = 'PAGO_FECHA_FUTURA';
  end if;
  -- Un pago siempre nace pendiente; lo confirma una RPC.
  new.estado := 'pendiente';
  new.monto_final_dop := null; new.fecha_pago_validada := null;
  new.periodo_desde := null; new.periodo_hasta := null;
  new.confirmado_por := null; new.confirmado_en := null; new.motivo_rechazo := null;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(new.liga_id::text || ':pagos', 0));
  select count(*) into v_pendientes from public.pagos where liga_id = new.liga_id and estado = 'pendiente';
  if v_pendientes >= 3 and not public.es_admin_plataforma() then
    raise exception using errcode = 'P0001', message = 'PAGO_MAXIMO_PENDIENTES';
  end if;
  return new;
end;
$$;

drop trigger if exists validar_pago_nuevo on public.pagos;
create trigger validar_pago_nuevo before insert on public.pagos
  for each row execute function public.validar_pago_nuevo();

-- ---------------------------------------------------------------------
-- Auditoría inmutable (G14)
-- ---------------------------------------------------------------------
create or replace function public.auditoria_inmutable()
returns trigger
language plpgsql
set search_path = pg_catalog
as $$
begin
  raise exception using errcode = 'P0001', message = 'AUDITORIA_INMUTABLE';
end;
$$;
drop trigger if exists auditoria_inmutable on public.auditoria;
create trigger auditoria_inmutable before update or delete on public.auditoria
  for each row execute function public.auditoria_inmutable();
drop trigger if exists auditoria_sin_truncate on public.auditoria;
create trigger auditoria_sin_truncate before truncate on public.auditoria
  for each statement execute function public.auditoria_inmutable();

create or replace function public.auditar(p_liga uuid, p_accion text, p_entidad text, p_entidad_id text,
                                          p_antes jsonb, p_despues jsonb)
returns void
language sql
security definer
set search_path = pg_catalog, public
as $$
  insert into public.auditoria (actor_id, actor_correo, liga_id, accion, entidad, entidad_id, antes, despues, origen)
  values (auth.uid(), auth.jwt() ->> 'email', p_liga, p_accion, p_entidad, p_entidad_id, p_antes, p_despues, 'plataforma');
$$;

create or replace function public.exigir_plataforma()
returns void
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $$
begin
  if not public.es_admin_plataforma() then
    raise exception using errcode = '42501', message = 'SOLO_PLATAFORMA';
  end if;
end;
$$;

-- ---------------------------------------------------------------------
-- Periodo que cubre un pago (sección 5 y Decisión 12 = B)
-- ---------------------------------------------------------------------
create or replace function public.periodo_de_pago(p_liga uuid, p_plan text, p_ciclo text)
returns table (desde date, hasta date)
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $$
declare
  s public.suscripciones;
  v_estado text := public.estado_suscripcion(p_liga);
  v_hoy date := public.hoy_rd();
  v_intervalo interval := case p_ciclo when 'anual' then interval '12 months' else interval '1 month' end;
begin
  select * into s from public.suscripciones where liga_id = p_liga;
  if found and s.plan_codigo = p_plan and s.ciclo in ('mensual', 'anual')
     and v_estado in ('activa', 'gracia') then
    -- Renovación del mismo plan: continúa sin huecos ni días regalados.
    desde := s.vence_el + 1;
    hasta := (s.vence_el + v_intervalo)::date;
  else
    -- Solo lectura, cambio de plan o paso de la prueba a un plan pagado.
    desde := v_hoy;
    hasta := (v_hoy + v_intervalo)::date;
  end if;
  return next;
end;
$$;

-- ---------------------------------------------------------------------
-- RPC de la plataforma
-- ---------------------------------------------------------------------
create or replace function public.confirmar_pago(p_pago uuid, p_monto_final numeric default null,
                                                 p_fecha_pago_validada date default null, p_notas text default null)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  g public.pagos;
  s_antes public.suscripciones;
  s_despues public.suscripciones;
  v_desde date;
  v_hasta date;
  v_fecha date;
begin
  perform public.exigir_plataforma();
  select * into g from public.pagos where id = p_pago for update;
  if not found then
    raise exception using errcode = 'P0001', message = 'PAGO_NO_EXISTE';
  end if;
  if g.estado <> 'pendiente' then
    raise exception using errcode = 'P0001', message = 'PAGO_NO_PENDIENTE';
  end if;
  v_fecha := coalesce(p_fecha_pago_validada, g.fecha_comprobante);
  if v_fecha > public.hoy_rd() then
    raise exception using errcode = 'P0001', message = 'PAGO_FECHA_FUTURA';
  end if;
  if p_monto_final is not null and p_monto_final < 0 then
    raise exception using errcode = 'P0001', message = 'PAGO_MONTO_NO_VALIDO';
  end if;

  select * into s_antes from public.suscripciones where liga_id = g.liga_id for update;
  select d.desde, d.hasta into v_desde, v_hasta from public.periodo_de_pago(g.liga_id, g.plan_codigo, g.ciclo) d;

  insert into public.suscripciones (liga_id, plan_codigo, ciclo, inicio_el, vence_el, cancelada_en, actualizado_en)
  values (g.liga_id, g.plan_codigo, g.ciclo, v_desde, v_hasta, null, now())
  on conflict (liga_id) do update set
    plan_codigo = excluded.plan_codigo, ciclo = excluded.ciclo, inicio_el = excluded.inicio_el,
    vence_el = excluded.vence_el, cancelada_en = null, actualizado_en = now()
  returning * into s_despues;

  update public.pagos set
    estado = 'confirmado',
    monto_final_dop = coalesce(p_monto_final, g.monto_dop),
    fecha_pago_validada = v_fecha,
    periodo_desde = v_desde,
    periodo_hasta = v_hasta,
    confirmado_por = auth.uid(),
    confirmado_en = now(),
    notas = coalesce(nullif(p_notas, ''), g.notas)
  where id = p_pago
  returning * into g;

  perform public.auditar(g.liga_id, 'confirmar_pago', 'pagos', g.id::text,
    jsonb_build_object('suscripcion', to_jsonb(s_antes)),
    jsonb_build_object('suscripcion', to_jsonb(s_despues), 'pago', to_jsonb(g)));

  insert into public.notificaciones (liga_id, tipo, canal, clave_periodo)
  values (g.liga_id, 'pago_confirmado', 'panel', g.id::text)
  on conflict (liga_id, tipo, clave_periodo) do nothing;

  return jsonb_build_object('pago', to_jsonb(g), 'suscripcion', to_jsonb(s_despues));
end;
$$;

create or replace function public.rechazar_pago(p_pago uuid, p_motivo text)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  g public.pagos;
  g_antes public.pagos;
begin
  perform public.exigir_plataforma();
  if coalesce(btrim(p_motivo), '') = '' then
    raise exception using errcode = 'P0001', message = 'PAGO_FALTA_MOTIVO';
  end if;
  select * into g_antes from public.pagos where id = p_pago for update;
  if not found then
    raise exception using errcode = 'P0001', message = 'PAGO_NO_EXISTE';
  end if;
  if g_antes.estado <> 'pendiente' then
    raise exception using errcode = 'P0001', message = 'PAGO_NO_PENDIENTE';
  end if;
  update public.pagos set estado = 'rechazado', motivo_rechazo = btrim(p_motivo),
    confirmado_por = auth.uid(), confirmado_en = now()
  where id = p_pago returning * into g;
  perform public.auditar(g.liga_id, 'rechazar_pago', 'pagos', g.id::text, to_jsonb(g_antes), to_jsonb(g));
  insert into public.notificaciones (liga_id, tipo, canal, clave_periodo)
  values (g.liga_id, 'pago_rechazado', 'panel', g.id::text)
  on conflict (liga_id, tipo, clave_periodo) do nothing;
  return to_jsonb(g);
end;
$$;

-- Un pago confirmado no se borra: se anula. Las fechas de la suscripción
-- se corrigen aparte con ajustar_suscripcion.
create or replace function public.anular_pago(p_pago uuid, p_motivo text)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  g public.pagos;
  g_antes public.pagos;
begin
  perform public.exigir_plataforma();
  if coalesce(btrim(p_motivo), '') = '' then
    raise exception using errcode = 'P0001', message = 'PAGO_FALTA_MOTIVO';
  end if;
  select * into g_antes from public.pagos where id = p_pago for update;
  if not found then
    raise exception using errcode = 'P0001', message = 'PAGO_NO_EXISTE';
  end if;
  if g_antes.estado <> 'confirmado' then
    raise exception using errcode = 'P0001', message = 'PAGO_NO_CONFIRMADO';
  end if;
  update public.pagos set estado = 'anulado', motivo_rechazo = btrim(p_motivo)
  where id = p_pago returning * into g;
  perform public.auditar(g.liga_id, 'anular_pago', 'pagos', g.id::text, to_jsonb(g_antes), to_jsonb(g));
  return to_jsonb(g);
end;
$$;

-- Pago recibido por otra vía (efectivo, etc.): nace y se confirma en la
-- misma transacción, por la misma RPC.
create or replace function public.registrar_pago_directo(p_liga uuid, p_plan text, p_ciclo text, p_monto numeric,
                                                         p_metodo text, p_referencia text, p_fecha_pago date,
                                                         p_notas text default null)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_id uuid;
begin
  perform public.exigir_plataforma();
  insert into public.pagos (liga_id, plan_codigo, ciclo, monto_dop, monto_esperado_dop, metodo, referencia,
                            fecha_comprobante, registrado_por, notas)
  values (p_liga, p_plan, p_ciclo, p_monto, 0, p_metodo, nullif(btrim(p_referencia), ''),
          p_fecha_pago, auth.uid(), nullif(btrim(p_notas), ''))
  returning id into v_id;
  return public.confirmar_pago(v_id, p_monto, p_fecha_pago, null);
end;
$$;

-- Cambiar plan, ajustar fechas o dar cortesía, sin pago de por medio.
create or replace function public.ajustar_suscripcion(p_liga uuid, p_plan text, p_ciclo text,
                                                      p_inicio date, p_vence date, p_motivo text)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  s_antes public.suscripciones;
  s_despues public.suscripciones;
begin
  perform public.exigir_plataforma();
  if coalesce(btrim(p_motivo), '') = '' then
    raise exception using errcode = 'P0001', message = 'SUSCRIPCION_FALTA_MOTIVO';
  end if;
  if p_ciclo not in ('prueba', 'mensual', 'anual', 'cortesia') then
    raise exception using errcode = 'P0001', message = 'SUSCRIPCION_CICLO_NO_VALIDO';
  end if;
  if (p_ciclo = 'cortesia') <> (p_vence is null) then
    raise exception using errcode = 'P0001', message = 'SUSCRIPCION_VENCIMIENTO_NO_VALIDO';
  end if;
  if p_vence is not null and p_inicio is not null and p_vence < p_inicio then
    raise exception using errcode = 'P0001', message = 'SUSCRIPCION_VENCIMIENTO_NO_VALIDO';
  end if;
  select * into s_antes from public.suscripciones where liga_id = p_liga for update;
  insert into public.suscripciones (liga_id, plan_codigo, ciclo, inicio_el, vence_el, cancelada_en, actualizado_en)
  values (p_liga, p_plan, p_ciclo, coalesce(p_inicio, public.hoy_rd()), p_vence, null, now())
  on conflict (liga_id) do update set
    plan_codigo = excluded.plan_codigo, ciclo = excluded.ciclo, inicio_el = excluded.inicio_el,
    vence_el = excluded.vence_el, cancelada_en = null, actualizado_en = now()
  returning * into s_despues;
  perform public.auditar(p_liga, 'ajustar_suscripcion', 'suscripciones', p_liga::text,
    to_jsonb(s_antes), to_jsonb(s_despues) || jsonb_build_object('motivo', btrim(p_motivo)));
  return to_jsonb(s_despues);
end;
$$;

-- Cancelar (conserva el plan hasta vence_el y luego solo lectura sin
-- gracia, Decisión 7) o deshacer la cancelación.
create or replace function public.cancelar_suscripcion(p_liga uuid, p_cancelar boolean, p_motivo text)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  s_antes public.suscripciones;
  s_despues public.suscripciones;
begin
  perform public.exigir_plataforma();
  if coalesce(btrim(p_motivo), '') = '' then
    raise exception using errcode = 'P0001', message = 'SUSCRIPCION_FALTA_MOTIVO';
  end if;
  select * into s_antes from public.suscripciones where liga_id = p_liga for update;
  if not found then
    raise exception using errcode = 'P0001', message = 'SUSCRIPCION_NO_EXISTE';
  end if;
  update public.suscripciones
     set cancelada_en = case when p_cancelar then now() else null end, actualizado_en = now()
   where liga_id = p_liga returning * into s_despues;
  perform public.auditar(p_liga, case when p_cancelar then 'cancelar_suscripcion' else 'reactivar_suscripcion' end,
    'suscripciones', p_liga::text, to_jsonb(s_antes), to_jsonb(s_despues) || jsonb_build_object('motivo', btrim(p_motivo)));
  return to_jsonb(s_despues);
end;
$$;

-- ---------------------------------------------------------------------
-- Comprobantes: bucket privado, sin acceso directo para nadie
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('comprobantes', 'comprobantes', false, 5242880,
        array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Restrictivas: aunque existiera una política antigua abierta, el navegador
-- no lista, lee, sube ni borra comprobantes. El servidor usa la llave de
-- servicio y entrega enlaces firmados de 60 segundos.
drop policy if exists comprobantes_sin_lectura on storage.objects;
create policy comprobantes_sin_lectura on storage.objects as restrictive for select
  using (bucket_id <> 'comprobantes');
drop policy if exists comprobantes_sin_insertar on storage.objects;
create policy comprobantes_sin_insertar on storage.objects as restrictive for insert
  with check (bucket_id <> 'comprobantes');
drop policy if exists comprobantes_sin_actualizar on storage.objects;
create policy comprobantes_sin_actualizar on storage.objects as restrictive for update
  using (bucket_id <> 'comprobantes');
drop policy if exists comprobantes_sin_borrar on storage.objects;
create policy comprobantes_sin_borrar on storage.objects as restrictive for delete
  using (bucket_id <> 'comprobantes');

-- ---------------------------------------------------------------------
-- Permisos (desde la 009 nada se concede por defecto)
-- ---------------------------------------------------------------------
revoke all on public.pagos from anon, authenticated;
grant select on public.pagos to authenticated;          -- RLS: admins de la liga y plataforma
grant all on public.pagos to service_role;

revoke all on function public.validar_pago_nuevo() from public, anon, authenticated, service_role;
revoke all on function public.auditoria_inmutable() from public, anon, authenticated, service_role;
revoke all on function public.auditar(uuid, text, text, text, jsonb, jsonb) from public, anon, authenticated, service_role;
revoke all on function public.exigir_plataforma() from public, anon, authenticated, service_role;
revoke all on function public.periodo_de_pago(uuid, text, text) from public, anon, authenticated;
grant execute on function public.periodo_de_pago(uuid, text, text) to service_role;

revoke all on function public.confirmar_pago(uuid, numeric, date, text) from public, anon;
revoke all on function public.rechazar_pago(uuid, text) from public, anon;
revoke all on function public.anular_pago(uuid, text) from public, anon;
revoke all on function public.registrar_pago_directo(uuid, text, text, numeric, text, text, date, text) from public, anon;
revoke all on function public.ajustar_suscripcion(uuid, text, text, date, date, text) from public, anon;
revoke all on function public.cancelar_suscripcion(uuid, boolean, text) from public, anon;
-- Responden solo a la plataforma (exigir_plataforma dentro de cada una).
grant execute on function public.confirmar_pago(uuid, numeric, date, text) to authenticated;
grant execute on function public.rechazar_pago(uuid, text) to authenticated;
grant execute on function public.anular_pago(uuid, text) to authenticated;
grant execute on function public.registrar_pago_directo(uuid, text, text, numeric, text, text, date, text) to authenticated;
grant execute on function public.ajustar_suscripcion(uuid, text, text, date, date, text) to authenticated;
grant execute on function public.cancelar_suscripcion(uuid, boolean, text) to authenticated;

commit;
