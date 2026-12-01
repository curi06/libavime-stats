-- =====================================================================
-- Quinteto Pro · 007 · Toda liga conserva al menos un Administrador
--
-- Auditoría de membresías v1.0, hallazgos A-2, A-6 y B-1. La API ya
-- comprueba que no se degrade, desactive ni quite al último Administrador
-- activo, pero:
--   * la comprobación no es atómica (dos cambios simultáneos pueden
--     pasarla a la vez);
--   * la API REST de Supabase permite a un administrador escribir en
--     miembros_liga sin pasar por esa comprobación.
-- Este trigger aplica la misma regla dentro de la base, para cualquier
-- cliente (incluida la clave de servicio que usa la API).
--
-- No cambia permisos ni políticas, no toca datos y no puede quitar el
-- acceso a nadie: solo rechaza cambios que dejarían una liga sin
-- Administrador activo en miembros_liga.
--
-- Excepciones:
--   * borrados en cascada (se elimina la liga o la cuenta de Auth);
--   * mantenimiento desde la consola SQL: solo si la conexión se abrió
--     con los roles postgres o supabase_admin (session_user) y la variable local
--       select set_config('quinteto.permitir_sin_administrador', 'on', true);
--     dentro de una transacción. La API (service_role) y los usuarios
--     (anon, authenticated) nunca pueden usarla.
--
-- Fuera de su alcance: TRUNCATE (no dispara triggers por fila; la API REST
-- no puede emitirlo) y cualquier trigger futuro que borre miembros_liga
-- desde dentro de otro trigger (pasaría como borrado en cascada).
--
-- Verificación local: supabase/pruebas/local/LEEME.md
--
-- Reversión:
--   drop trigger if exists miembros_conservar_administrador on public.miembros_liga;
--   drop function if exists public.miembros_conservar_administrador();
-- =====================================================================

begin;

create or replace function public.miembros_conservar_administrador()
returns trigger
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_quedan integer;
begin
  -- Solo importa si la fila era un Administrador activo.
  if not (old.rol = 'Administrador' and old.activo) then
    if tg_op = 'DELETE' then return old; end if;
    return new;
  end if;

  -- Sigue siendo Administrador activo de la misma liga: nada que comprobar.
  if tg_op = 'UPDATE'
     and new.rol = 'Administrador' and new.activo and new.liga_id = old.liga_id then
    return new;
  end if;

  -- Borrado en cascada (se elimina la liga o la cuenta de Auth).
  if tg_op = 'DELETE' and pg_trigger_depth() > 1 then
    return old;
  end if;

  -- Mantenimiento explícito desde la consola SQL. Se usa session_user
  -- (rol con el que se abrió la conexión): dentro de esta función
  -- SECURITY DEFINER, current_user siempre es su dueño. Las peticiones
  -- de la API REST, también con la clave de servicio, entran como
  -- authenticator, así que nunca cumplen esta condición.
  if session_user in ('postgres', 'supabase_admin')
     and coalesce(current_setting('quinteto.permitir_sin_administrador', true), '') = 'on' then
    if tg_op = 'DELETE' then return old; end if;
    return new;
  end if;

  -- Serializa los cambios de una misma liga con una escritura real (sin
  -- cambiar valores) sobre su fila en ligas:
  --   * READ COMMITTED (PostgREST, API, consola): un segundo cambio
  --     simultáneo espera aquí y el recuento siguiente, con una instantánea
  --     nueva, ya ve el resultado del primero.
  --   * REPEATABLE READ / SERIALIZABLE: el segundo cambio falla con un
  --     error de serialización (40001) en vez de contar con datos viejos.
  --     Un simple SELECT ... FOR UPDATE no daría esta garantía, porque
  --     bloquear una fila no la modifica.
  -- estado no es clave de ninguna FK: el bloqueo es FOR NO KEY UPDATE y no
  -- frena las inserciones de partidos, equipos, etc. de esa liga.
  update public.ligas set estado = estado where id = old.liga_id;
  if not found then
    if tg_op = 'DELETE' then return old; end if;
    return new;
  end if;

  select count(*) into v_quedan
  from public.miembros_liga
  where liga_id = old.liga_id
    and rol = 'Administrador'
    and activo
    and usuario_id <> old.usuario_id;

  if v_quedan = 0 then
    raise exception 'ultimo_administrador: la liga debe conservar al menos un administrador activo'
      using errcode = 'P0001';
  end if;

  if tg_op = 'DELETE' then return old; end if;

  return new;
end;
$$;

revoke all on function public.miembros_conservar_administrador() from public, anon, authenticated;

drop trigger if exists miembros_conservar_administrador on public.miembros_liga;
create trigger miembros_conservar_administrador
  before update or delete on public.miembros_liga
  for each row execute function public.miembros_conservar_administrador();

commit;
