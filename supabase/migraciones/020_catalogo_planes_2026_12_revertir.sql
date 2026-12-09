-- =====================================================================
-- Quinteto Pro · Reversión de la 020: vuelve al catálogo de la 012
-- (4/60, 8/120 RD$1,000, 16/300 RD$1,500, ilimitado RD$2,000).
-- =====================================================================

begin;

update public.planes set max_equipos = 4,  max_jugadores = 60,  actualizado_en = now() where codigo = 'free_trial';
update public.planes set max_equipos = 8,  max_jugadores = 120, precio_mensual_dop = 1000, precio_anual_dop = 9600,  actualizado_en = now() where codigo = 'basico';
update public.planes set max_equipos = 16, max_jugadores = 300, precio_mensual_dop = 1500, precio_anual_dop = 14400, actualizado_en = now() where codigo = 'liga';
update public.planes set max_equipos = null, max_jugadores = null, precio_mensual_dop = 2000, precio_anual_dop = 19200, actualizado_en = now() where codigo = 'liga_pro';

commit;
