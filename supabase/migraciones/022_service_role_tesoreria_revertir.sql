-- Reversión de la 022: no se recomienda (dejaría al servidor sin acceso a la tesorería).
-- Si fuera imprescindible: revoke all on table public.<tabla> from service_role; tabla por tabla, con decisión de EMMI.
select 'La 022 no tiene reversión automática' as aviso;
