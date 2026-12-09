-- =====================================================================
-- Quinteto Pro · Reversión de la 017
-- La 017 solo quita privilegios que la aplicación no usa; deshacerla
-- volvería a abrir TRUNCATE, REFERENCES y TRIGGER a anon y authenticated.
-- No se recomienda. Si fuera imprescindible, conceder de nuevo con:
--   grant all on table public.<tabla> to anon, authenticated;
-- (decisión expresa de EMMI, tabla por tabla).
-- =====================================================================
select 'La 017 no tiene reversión automática' as aviso;
