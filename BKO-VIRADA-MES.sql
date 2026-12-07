-- Execute uma vez no SQL Editor. Não exclui pedidos durante a instalação.
begin;
create table if not exists public.bko_competencia (id integer primary key check(id=1), mes date not null check(extract(day from mes)=1));
insert into public.bko_competencia values (1,'2026-12-01') on conflict do nothing;
alter table public.bko_competencia enable row level security;
revoke all on public.bko_competencia from anon, authenticated;
grant select on public.bko_competencia to authenticated;
drop policy if exists bko_competencia_leitura on public.bko_competencia;
create policy bko_competencia_leitura on public.bko_competencia for select to authenticated using (true);
create or replace function public.bko_virada(p_confirmar boolean default false,p_snapshot text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare atual date; proximo date; nome text; assinatura text; total integer; excluir integer; incertos integer; dados jsonb;
begin
 if auth.uid() is null or coalesce(auth.jwt()->'app_metadata'->>'bko_virada','') <> 'true' then raise exception 'Acesso exclusivo da Diretoria'; end if;
 select mes into atual from public.bko_competencia where id=1 for update;
 proximo := (atual + interval '1 month')::date;
 nome := (array['JANEIRO','FEVEREIRO','MARÇO','ABRIL','MAIO','JUNHO','JULHO','AGOSTO','SETEMBRO','OUTUBRO','NOVEMBRO','DEZEMBRO'])[extract(month from atual)::int];
 lock table public.bko_orders in share row exclusive mode;
 select count(*), count(*) filter(where upper(trim(tramitacao))=nome), count(*) filter(where tramitacao is null or upper(trim(tramitacao)) not in ('JANEIRO','FEVEREIRO','MARÇO','ABRIL','MAIO','JUNHO','JULHO','AGOSTO','SETEMBRO','OUTUBRO','NOVEMBRO','DEZEMBRO')), coalesce(jsonb_agg(to_jsonb(o) order by id),'[]'::jsonb) into total,excluir,incertos,dados from public.bko_orders o;
 assinatura := md5(atual::text || dados::text);
 if p_confirmar then
  if p_snapshot is distinct from assinatura then raise exception 'Pedidos alterados. Gere nova prévia e exportação.'; end if;
  if incertos>0 then raise exception 'Existem pedidos sem tramitação válida. Corrija antes de continuar.'; end if;
  delete from public.bko_orders where upper(trim(tramitacao))=nome;
  update public.bko_competencia set mes=proximo where id=1;
 end if;
 return jsonb_build_object('atual',atual,'proximo',proximo,'excluir',excluir,'manter',total-excluir,'incertos',incertos,'snapshot',assinatura,'pedidos',case when p_confirmar then null else dados end);
end $$;
revoke all on function public.bko_virada(boolean,text) from public,anon,authenticated;
grant execute on function public.bko_virada(boolean,text) to authenticated;
commit;
-- Autorize apenas os usuários da Diretoria, substituindo o e-mail e executando separadamente:
-- update auth.users set raw_app_meta_data=coalesce(raw_app_meta_data,'{}'::jsonb)||'{"bko_virada":true}'::jsonb where email='EMAIL_DIRETORIA';
-- Depois, sair e entrar novamente no BKO.
