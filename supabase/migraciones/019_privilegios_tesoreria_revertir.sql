-- =====================================================================
-- Quinteto Pro · Reversión de la 019
-- La 019 solo quita privilegios que nadie usa. Deshacerla volvería a abrir
-- TRUNCATE a anon y authenticated, así que no se recomienda. Si fuera
-- imprescindible devolver el estado anterior (todo a anon y authenticated):
--   grant all on table public.<tabla> to anon, authenticated;
-- solo con decisión expresa de EMMI, tabla por tabla.
-- =====================================================================
select 'La 019 no tiene reversión automática' as aviso;
