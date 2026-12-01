-- Preflight de G-5j para el pase 002–007.
-- Solo lectura: ejecutar por separado, antes del lote, en modo read_only.
-- No añadirlo al texto conjunto de migraciones.
--
-- Comprueba si, al crear public.miembros_conservar_administrador() como
-- postgres y después del REVOKE de 007 L112 a PUBLIC, anon y authenticated,
-- postgres conservaría EXECUTE para crear el trigger de 007 L115.
-- Esta es la misma predicción de ACL que G-5j en el bloque de guardias.

with executor as (
  select to_regrole('postgres')::oid as role_oid
), acl_prevista as (
  select e.role_oid,
         case when e.role_oid is null then null::aclitem[]
              else coalesce(
                     (select d.defaclacl
                        from pg_default_acl d
                       where d.defaclrole = e.role_oid
                         and d.defaclnamespace = 0
                         and d.defaclobjtype = 'f'),
                     acldefault('f', e.role_oid)
                   )
                   || coalesce(
                     (select d.defaclacl
                        from pg_default_acl d
                       where d.defaclrole = e.role_oid
                         and d.defaclnamespace = to_regnamespace('public')
                         and d.defaclobjtype = 'f'),
                     '{}'::aclitem[]
                   )
          end as pred_f
    from executor e
), comprobacion as (
  select a.role_oid,
         coalesce((select r.rolsuper from pg_roles r where r.oid = a.role_oid), false)
           as postgres_superuser,
         case when a.role_oid is null then false
              else exists (
                select 1
                  from aclexplode(coalesce(a.pred_f, '{}'::aclitem[])) x
                 where x.privilege_type = 'EXECUTE'
                   and x.grantee is distinct from 0::oid
                   and x.grantee is distinct from to_regrole('anon')::oid
                   and x.grantee is distinct from to_regrole('authenticated')::oid
                   and pg_has_role('postgres', x.grantee, 'USAGE')
              )
          end as execute_previsto_tras_revoke
    from acl_prevista a
)
select role_oid is not null as postgres_existe,
       postgres_superuser,
       execute_previsto_tras_revoke,
       (role_oid is not null and
          (postgres_superuser or execute_previsto_tras_revoke)) as g5j_ok
  from comprobacion;
