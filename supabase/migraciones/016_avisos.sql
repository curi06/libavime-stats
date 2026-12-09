-- =====================================================================
-- Quinteto Pro · 016 · Avisos en el panel y WhatsApp (Fase F, v1.2)
--
-- Requiere 012 a 015. Ensayo solo en PRUEBAS; en producción solo con
-- autorización expresa de EMMI. Sin correo automático (Decisión 8).
--
-- Los avisos se calculan al cargar la página (sin tareas programadas). La
-- tabla notificaciones registra los leídos y los WhatsApp enviados para no
-- repetirlos (único por liga, tipo y periodo).
-- - Liga: "vence pronto" y "prueba por terminar" a 7 y a 1 día, pagos
--   confirmados o rechazados. Gracia y solo lectura siguen como aviso fijo
--   (no se descartan): los muestra AvisoPlan desde resumen_plan.
-- - EMMI: vencimientos de la semana con el contacto de la liga y si ya se
--   le escribió por WhatsApp para ese vencimiento.
-- =====================================================================

begin;

-- Avisos pendientes de una liga (solo sus administradores y la plataforma).
create or replace function public.avisos_liga(p_liga uuid)
returns table (tipo text, clave text, datos jsonb)
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $$
declare
  s public.suscripciones;
  v_estado text;
  v_faltan integer;
  v_tipo text;
begin
  if not public.es_admin_liga(p_liga) then
    raise exception using errcode = '42501', message = 'SOLO_ADMINISTRADORES';
  end if;

  v_estado := public.estado_suscripcion(p_liga);
  select * into s from public.suscripciones x where x.liga_id = p_liga;

  if found and s.vence_el is not null and v_estado in ('prueba', 'activa') then
    v_faltan := s.vence_el - public.hoy_rd();
    if v_faltan between 0 and 7 then
      v_tipo := case when v_estado = 'prueba' then 'prueba' else 'vence' end
             || case when v_faltan <= 1 then '_1' else '_7' end;
      if not exists (select 1 from public.notificaciones n
                     where n.liga_id = p_liga and n.tipo = v_tipo and n.clave_periodo = s.vence_el::text
                       and n.leida_en is not null) then
        tipo := v_tipo;
        clave := s.vence_el::text;
        datos := jsonb_build_object('vence_el', s.vence_el, 'faltan', v_faltan, 'plan', s.plan_codigo,
                                   'cancelada', s.cancelada_en is not null);
        return next;
      end if;
    end if;
  end if;

  -- Pagos confirmados o rechazados aún no leídos.
  return query
    select n.tipo, n.clave_periodo,
           jsonb_build_object('plan', g.plan_codigo, 'ciclo', g.ciclo, 'estado', g.estado,
                              'periodo_desde', g.periodo_desde, 'periodo_hasta', g.periodo_hasta,
                              'motivo', g.motivo_rechazo)
    from public.notificaciones n
    left join public.pagos g on g.id::text = n.clave_periodo
    where n.liga_id = p_liga and n.tipo in ('pago_confirmado', 'pago_rechazado') and n.leida_en is null
    order by n.creada_en desc;
end;
$$;

create or replace function public.marcar_aviso_leido(p_liga uuid, p_tipo text, p_clave text)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if not public.es_admin_liga(p_liga) then
    raise exception using errcode = '42501', message = 'SOLO_ADMINISTRADORES';
  end if;
  if p_tipo not in ('vence_7', 'vence_1', 'prueba_7', 'prueba_1', 'pago_confirmado', 'pago_rechazado')
     or coalesce(p_clave, '') = '' or char_length(p_clave) > 64 then
    raise exception using errcode = 'P0001', message = 'AVISO_NO_VALIDO';
  end if;
  insert into public.notificaciones (liga_id, tipo, canal, clave_periodo, leida_en)
  values (p_liga, p_tipo, 'panel', p_clave, now())
  on conflict (liga_id, tipo, clave_periodo)
  do update set leida_en = coalesce(public.notificaciones.leida_en, now());
end;
$$;

-- EMMI: ligas que vencen en los próximos 7 días o que ya están en gracia o
-- en solo lectura reciente (hasta 15 días), con el contacto de la solicitud.
create or replace function public.vencimientos_semana()
returns table (liga_id uuid, slug text, nombre text, plan_codigo text, ciclo text, vence_el date,
               estado text, contacto_nombre text, contacto_telefono text, whatsapp_enviado boolean)
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $$
begin
  if not public.es_admin_plataforma() then
    raise exception using errcode = '42501', message = 'SOLO_PLATAFORMA';
  end if;
  return query
    select l.id, l.slug, l.nombre, s.plan_codigo, s.ciclo, s.vence_el,
           public.estado_suscripcion(l.id),
           sol.contacto_nombre, sol.contacto_telefono,
           exists (select 1 from public.notificaciones n
                   where n.liga_id = l.id and n.tipo = 'wa_recordatorio' and n.clave_periodo = s.vence_el::text)
    from public.ligas l
    join public.suscripciones s on s.liga_id = l.id
    left join lateral (
      select x.contacto_nombre, x.contacto_telefono from public.solicitudes_liga x
      where x.liga_id = l.id order by x.revisada_en desc nulls last, x.creada_en desc limit 1
    ) sol on true
    where l.estado = 'activa' and s.ciclo <> 'cortesia'
      and s.vence_el between public.hoy_rd() - 15 and public.hoy_rd() + 7
    order by s.vence_el;
end;
$$;

create or replace function public.marcar_whatsapp_enviado(p_liga uuid, p_clave text)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if not public.es_admin_plataforma() then
    raise exception using errcode = '42501', message = 'SOLO_PLATAFORMA';
  end if;
  if coalesce(p_clave, '') = '' or char_length(p_clave) > 64 then
    raise exception using errcode = 'P0001', message = 'AVISO_NO_VALIDO';
  end if;
  insert into public.notificaciones (liga_id, tipo, canal, clave_periodo)
  values (p_liga, 'wa_recordatorio', 'whatsapp', p_clave)
  on conflict (liga_id, tipo, clave_periodo) do nothing;
end;
$$;

revoke all on function public.avisos_liga(uuid) from public, anon;
revoke all on function public.marcar_aviso_leido(uuid, text, text) from public, anon;
revoke all on function public.vencimientos_semana() from public, anon;
revoke all on function public.marcar_whatsapp_enviado(uuid, text) from public, anon;
grant execute on function public.avisos_liga(uuid) to authenticated;
grant execute on function public.marcar_aviso_leido(uuid, text, text) to authenticated;
grant execute on function public.vencimientos_semana() to authenticated;
grant execute on function public.marcar_whatsapp_enviado(uuid, text) to authenticated;

commit;
