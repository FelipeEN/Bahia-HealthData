-- Diagnósticos somente de leitura, execute antes da migração.
select n.nspname, c.relname, c.relrowsecurity, c.relforcerowsecurity from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relname in ('perfis','favoritos','consultas','pesquisas_salvas','registros_epidemiologicos','auditoria_fontes');
select * from pg_policies where schemaname='public' and tablename in ('perfis','favoritos','consultas','pesquisas_salvas','registros_epidemiologicos','auditoria_fontes');
select conrelid::regclass, conname, pg_get_constraintdef(oid) from pg_constraint where conrelid in ('public.perfis'::regclass,'public.favoritos'::regclass,'public.consultas'::regclass);
select table_name,column_name,data_type,is_identity,column_default from information_schema.columns where table_schema='public' and table_name in ('perfis','favoritos','consultas','pesquisas_salvas');
select usuario_id,codigo_ibge,count(*) from public.favoritos group by usuario_id,codigo_ibge having count(*)>1;
select pg_get_functiondef(t.tgfoid) from pg_trigger t where t.tgrelid='auth.users'::regclass and t.tgname='on_auth_user_created' and not t.tgisinternal;
-- search_path, SECURITY DEFINER e ACL efetiva da função real da trigger.
select p.oid::regprocedure, p.prosecdef, p.proconfig, p.proacl,
  has_function_privilege('anon',p.oid,'EXECUTE') as anon_execute,
  has_function_privilege('authenticated',p.oid,'EXECUTE') as authenticated_execute
from pg_trigger t join pg_proc p on p.oid=t.tgfoid
where t.tgrelid='auth.users'::regclass and t.tgname='on_auth_user_created' and not t.tgisinternal;
select grantee,table_name,privilege_type from information_schema.role_table_grants where table_schema='public' and table_name in ('perfis','favoritos','consultas','pesquisas_salvas','registros_epidemiologicos','auditoria_fontes') and grantee in ('PUBLIC','anon','authenticated') order by table_name,grantee;
select grantee,table_name,column_name,privilege_type from information_schema.column_privileges where table_schema='public' and table_name in ('perfis','favoritos','consultas','pesquisas_salvas','registros_epidemiologicos','auditoria_fontes') and grantee in ('PUBLIC','anon','authenticated') order by table_name,grantee,column_name;
select r.rolname, m.rolname as inherited_role from pg_auth_members a join pg_roles r on r.oid=a.member join pg_roles m on m.oid=a.roleid where r.rolname in ('anon','authenticated');
