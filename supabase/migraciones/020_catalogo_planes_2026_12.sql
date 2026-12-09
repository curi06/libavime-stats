-- =====================================================================
-- Quinteto Pro · 020 · Catálogo de planes (decisión de EMMI, 2026-12-09)
--
-- Límites pensados para que el número de equipos marque el plan y cada
-- equipo pueda inscribir una plantilla normal (~12 jugadores):
--   Free Trial   4 equipos ·  40 jugadores · gratis (30 días)
--   Básico       6 equipos ·  72 jugadores · RD$ 1,000 / mes · 9,600 / año
--   Liga        10 equipos · 120 jugadores · RD$ 1,700 / mes · 16,320 / año
--   Liga Pro    ilimitados                 · RD$ 2,500 / mes · 24,000 / año
-- Descuento anual del 20 %. Administradores, anotadores, entrenadores,
-- almacenamiento y funciones no cambian.
--
-- Efecto sobre ligas existentes: ninguna se bloquea ni pierde datos. Si una
-- liga ya supera su nuevo límite, conserva todo y solo no puede añadir más
-- (regla 5 de la especificación). Los pagos ya registrados conservan su
-- monto; el precio nuevo aplica a los pagos nuevos (regla 10).
-- =====================================================================

begin;

update public.planes set max_equipos = 4,  max_jugadores = 40,  actualizado_en = now() where codigo = 'free_trial';
update public.planes set max_equipos = 6,  max_jugadores = 72,  precio_mensual_dop = 1000, precio_anual_dop = 9600,  actualizado_en = now() where codigo = 'basico';
update public.planes set max_equipos = 10, max_jugadores = 120, precio_mensual_dop = 1700, precio_anual_dop = 16320, actualizado_en = now() where codigo = 'liga';
update public.planes set max_equipos = null, max_jugadores = null, precio_mensual_dop = 2500, precio_anual_dop = 24000, actualizado_en = now() where codigo = 'liga_pro';

commit;

select jsonb_agg(jsonb_build_object('plan', codigo, 'equipos', max_equipos, 'jugadores', max_jugadores,
                                    'mensual', precio_mensual_dop, 'anual', precio_anual_dop) order by orden) as v
from public.planes;
