-- Revierte la 025: quita disparadores, funciones y las dos tablas (se pierden
-- los dispositivos registrados y el historial de avisos).
begin;
drop trigger if exists aviso_app_partido on public.partidos;
drop trigger if exists aviso_app_inicio_partido on public.estadisticas_partido;
drop trigger if exists aviso_app_actividad on public.actividades_liga;
drop function if exists public.aviso_app_partido();
drop function if exists public.aviso_app_inicio_partido();
drop function if exists public.aviso_app_actividad();
drop function if exists public.encolar_recordatorios_app();
drop function if exists public.enviar_aviso_manual(uuid, text, text);
drop function if exists public.encolar_aviso_app(uuid, text, text, text, text, text);
drop function if exists public.nombre_liga_aviso(uuid);
drop table if exists public.avisos_app;
drop table if exists public.dispositivos_app;
commit;
