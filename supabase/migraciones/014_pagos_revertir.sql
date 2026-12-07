-- =====================================================================
-- Quinteto Pro · Reversión de la 014 (cobros manuales)
-- Quita pagos, RPC de cobro y suscripción, la inmutabilidad de la
-- auditoría y las políticas del bucket "comprobantes".
-- ⚠️ Borra la tabla pagos (con su historial). Los archivos del bucket
-- "comprobantes" no se borran aquí: vaciarlo antes desde el panel de
-- Supabase si se quiere eliminar el bucket.
-- =====================================================================

begin;

drop function if exists public.cancelar_suscripcion(uuid, boolean, text);
drop function if exists public.ajustar_suscripcion(uuid, text, text, date, date, text);
drop function if exists public.registrar_pago_directo(uuid, text, text, numeric, text, text, date, text);
drop function if exists public.anular_pago(uuid, text);
drop function if exists public.rechazar_pago(uuid, text);
drop function if exists public.confirmar_pago(uuid, numeric, date, text);
drop function if exists public.periodo_de_pago(uuid, text, text);
drop function if exists public.exigir_plataforma();
drop function if exists public.auditar(uuid, text, text, text, jsonb, jsonb);

drop trigger if exists auditoria_inmutable on public.auditoria;
drop trigger if exists auditoria_sin_truncate on public.auditoria;
drop function if exists public.auditoria_inmutable();

drop table if exists public.pagos;
drop function if exists public.validar_pago_nuevo();

drop policy if exists comprobantes_sin_lectura on storage.objects;
drop policy if exists comprobantes_sin_insertar on storage.objects;
drop policy if exists comprobantes_sin_actualizar on storage.objects;
drop policy if exists comprobantes_sin_borrar on storage.objects;

commit;
