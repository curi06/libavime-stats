-- =====================================================================
-- Quinteto Pro · Paso 0 del pase de las Fases A–F (SOLO LECTURA)
--
-- Una sola consulta que devuelve un JSON con todo lo necesario para decidir
-- si el pase puede seguir (ver supabase/PASE_FASES_A_F.md, paso 0). No
-- escribe nada. No devuelve correos ni nombres de personas: solo conteos,
-- identificadores de ligas y nombres de objetos de la base.
-- Se ejecuta en modo read_only y solo con autorización expresa de EMMI.
-- =====================================================================

select jsonb_build_object(

  -- 0a · Migraciones aplicadas -------------------------------------------
  'funciones_presentes', (
    select coalesce(jsonb_agg(p.proname order by p.proname), '[]'::jsonb)
    from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.proname in (
        -- 002/005/007
        'es_admin_liga', 'es_miembro_liga', 'puede_planilla_liga', 'mi_rol_en_liga',
        'es_admin_plataforma', 'liga_visible', 'liga_de_archivo', 'puede_administrar_archivo',
        'miembros_conservar_administrador',
        -- 010
        'es_admin_liga_activa', 'validar_liga_activa_para_escritura',
        'bloquear_escritura_liga_inactiva', 'bloquear_edicion_liga_inactiva', 'aprobar_solicitud_liga',
        -- 011–016 (deberían NO estar)
        'activar_temporada', 'limitar_columnas_anotador', 'hoy_rd', 'resumen_plan',
        'liga_puede_escribir', 'confirmar_pago', 'equipo_de_entrenador', 'avisos_liga')),
  'tablas_nuevas_presentes', (
    select coalesce(jsonb_agg(t), '[]'::jsonb) from unnest(array[
      'public.planes', 'public.suscripciones', 'public.pagos', 'public.auditoria',
      'public.notificaciones', 'public.plataforma_configuracion']) t
    where to_regclass(t) is not null),
  'trigger_zz_en_tablas', (
    select coalesce(jsonb_agg(c.relname order by c.relname), '[]'::jsonb)
    from pg_trigger g join pg_class c on c.oid = g.tgrelid
    where g.tgname = 'zz_bloquear_escritura_liga_inactiva' and not g.tgisinternal),
  'privilegios_009_pendientes', (   -- vacío = la 009 está aplicada
    select coalesce(jsonb_agg(x), '[]'::jsonb) from (
      select r || ' ' || pr || ' ' || t as x
      from unnest(array['anon', 'authenticated']) r,
           unnest(array['TRUNCATE', 'REFERENCES', 'TRIGGER']) pr,
           unnest(array['public.ligas', 'public.miembros_liga',
                        'public.administradores_plataforma', 'public.solicitudes_liga']) t
      where has_table_privilege(r, t, pr)) q),
  'privilegios_por_defecto', (      -- permisos que reciben las tablas nuevas
    select coalesce(jsonb_agg(jsonb_build_object(
      'rol_creador', pg_get_userbyid(d.defaclrole), 'esquema', d.defaclnamespace::regnamespace::text,
      'tipo', d.defaclobjtype, 'acl', d.defaclacl::text)), '[]'::jsonb)
    from pg_default_acl d
    where d.defaclnamespace = 'public'::regnamespace or d.defaclnamespace = 0),
  'es_administrador_volatilidad', ( -- la 008 la deja en 's' (estable); comparar con el valor esperado
    select p.provolatile from pg_proc p
    where p.pronamespace = 'public'::regnamespace and p.proname = 'es_administrador' limit 1),

  -- 0b · Acceso de LIBAVIME (sin correos) ----------------------------------
  'libavime', (
    select jsonb_build_object(
      'estado', (select l.estado from public.ligas l where l.id = '00000000-0000-0000-0000-00000000a001'),
      'admins_miembros_liga', (select count(*) from public.miembros_liga m
        where m.liga_id = '00000000-0000-0000-0000-00000000a001' and m.activo and m.rol = 'Administrador'),
      'admins_admin_usuarios', (select count(*) from public.admin_usuarios a
        where a.activo and a.rol = 'Administrador'),
      'admins_heredados_sin_fila_en_miembros', (select count(*) from public.admin_usuarios a
        where a.activo and a.rol = 'Administrador' and not exists (
          select 1 from public.miembros_liga m
          where m.liga_id = '00000000-0000-0000-0000-00000000a001' and m.usuario_id = a.id
            and m.activo and m.rol = 'Administrador')),
      'anotadores_miembros_liga', (select count(*) from public.miembros_liga m
        where m.liga_id = '00000000-0000-0000-0000-00000000a001' and m.activo
          and (m.rol = 'Planilla' or m.puede_planilla)),
      'plataforma_registrada', (select count(*) from public.administradores_plataforma))),

  -- 0c · Ligas y consumo (frente a Free Trial: 4 / 60 / 1 / 1 / 250 MB) -----
  'ligas', (
    select coalesce(jsonb_agg(jsonb_build_object(
      'slug', l.slug, 'estado', l.estado,
      'equipos', (select count(*) from public.equipos e where e.liga_id = l.id),
      'jugadores', (select count(*) from public.jugadores j where j.liga_id = l.id),
      'administradores', (select count(*) from public.miembros_liga m
        where m.liga_id = l.id and m.activo and m.rol = 'Administrador'),
      'anotadores', (select count(*) from public.miembros_liga m
        where m.liga_id = l.id and m.activo and (m.rol = 'Planilla' or (m.rol = 'Consulta' and m.puede_planilla))),
      'consulta', (select count(*) from public.miembros_liga m
        where m.liga_id = l.id and m.activo and m.rol = 'Consulta' and not m.puede_planilla),
      'almacenamiento_mb', round(coalesce((
        select sum(coalesce((o.metadata->>'size')::bigint, 0)) from storage.objects o
        where o.bucket_id in ('Equipos', 'Jugadores', 'jugadores', 'Ligas', 'libavime-disenos')
          and coalesce(public.liga_de_archivo(o.name),
                       case when o.bucket_id <> 'Ligas' then '00000000-0000-0000-0000-00000000a001'::uuid end) = l.id
      ), 0) / 1048576.0, 1)) order by l.creada_en), '[]'::jsonb)
    from public.ligas l),

  -- 0d · Temporadas activas duplicadas (la 011 fallaría) -------------------
  'ligas_con_varias_temporadas_activas', (
    select coalesce(jsonb_agg(jsonb_build_object('liga_id', liga_id, 'activas', n)), '[]'::jsonb)
    from (select liga_id, count(*) n from public.admin_temporadas where activa group by liga_id having count(*) > 1) q),

  -- 0e · Roles de miembros (la 015 cambia la restricción) ------------------
  'roles_miembros', (
    select coalesce(jsonb_object_agg(rol || case when puede_planilla then '+planilla' else '' end, n), '{}'::jsonb)
    from (select rol, puede_planilla, count(*) n from public.miembros_liga group by 1, 2) q),
  'restricciones_miembros', (
    select coalesce(jsonb_agg(conname order by conname), '[]'::jsonb)
    from pg_constraint where conrelid = 'public.miembros_liga'::regclass and contype = 'c'),

  -- Buckets (la 011 fija límites; la 014 crea "comprobantes") --------------
  'buckets', (
    select coalesce(jsonb_agg(jsonb_build_object('id', b.id, 'publico', b.public,
      'limite', b.file_size_limit, 'tipos', b.allowed_mime_types) order by b.id), '[]'::jsonb)
    from storage.buckets b),
  'archivos_mayores_5mb', (
    select count(*) from storage.objects o
    where o.bucket_id in ('Equipos', 'Jugadores', 'jugadores', 'Ligas')
      and coalesce((o.metadata->>'size')::bigint, 0) > 5242880),

  -- Paso 4b: ¿sigue la política de listado público de diseños? -------------
  'politicas_lectura_disenos', (
    select coalesce(jsonb_agg(policyname order by policyname), '[]'::jsonb)
    from pg_policies
    where schemaname = 'storage' and tablename = 'objects' and cmd = 'SELECT'
      and qual ilike '%libavime-disenos%')
) as paso0;
