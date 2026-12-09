-- =====================================================================
-- Quinteto Pro · Reversión de la 016 (avisos)
-- Quita las funciones. Las filas de notificaciones se conservan (la tabla
-- es de la 012).
-- =====================================================================

begin;

drop function if exists public.marcar_whatsapp_enviado(uuid, text);
drop function if exists public.vencimientos_semana();
drop function if exists public.marcar_aviso_leido(uuid, text, text);
drop function if exists public.avisos_liga(uuid);

commit;
