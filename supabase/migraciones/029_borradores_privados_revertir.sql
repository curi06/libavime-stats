-- =====================================================================
-- Reversión de la 029. ANTES: volver el código anterior.
--
-- Se detiene si quedan archivos en "disenos-borradores": hay que publicarlos o
-- borrarlos desde la galería (con el código nuevo). No reabre el listado
-- público de los diseños (paso 4b). El contenedor vacío se conserva, privado:
-- Supabase no permite borrarlo por SQL.
-- =====================================================================

begin;

do $$
declare
  v_def text := pg_get_functiondef('public.consumo_liga(uuid)'::regprocedure);
begin
  if exists (select 1 from storage.objects where bucket_id = 'disenos-borradores') then
    raise exception '029: quedan borradores en el contenedor privado; no se cambia nada';
  end if;
  execute replace(v_def, '''libavime-disenos'', ''disenos-borradores'')', '''libavime-disenos'')');
end $$;

commit;
