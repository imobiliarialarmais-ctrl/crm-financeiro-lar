-- CRM Financeiro Lar+ · estrutura base
-- Perfis, regras, espelho do Imobzi, repasses, cobrança, conquistados, contas, manutenção, auditoria.

create extension if not exists pg_cron;
create extension if not exists pg_net;

-- ---------- perfis e permissões ----------
create table if not exists public.perfis (
  id uuid primary key references auth.users(id) on delete cascade,
  nome text not null default '',
  email text not null default '',
  papel text not null default 'leitura' check (papel in ('admin','financeiro','atendente','leitura')),
  ativo boolean not null default false,
  criado_em timestamptz not null default now()
);

create or replace function public.meu_papel() returns text
language sql stable security definer set search_path = public as $$
  select papel from public.perfis where id = auth.uid() and ativo
$$;

create or replace function public.pode(papeis text[]) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.meu_papel() = any(papeis), false)
$$;

-- primeiro usuário vira admin ativo; os demais entram inativos e aguardam aprovação
create or replace function public.novo_usuario() returns trigger
language plpgsql security definer set search_path = public as $$
declare primeiro boolean;
begin
  select not exists(select 1 from public.perfis) into primeiro;
  insert into public.perfis(id, nome, email, papel, ativo)
  values (new.id, coalesce(new.raw_user_meta_data->>'nome', split_part(new.email,'@',1)), new.email,
          case when primeiro then 'admin' else 'leitura' end, primeiro);
  return new;
end $$;
drop trigger if exists ao_criar_usuario on auth.users;
create trigger ao_criar_usuario after insert on auth.users for each row execute function public.novo_usuario();

-- ---------- regras (configuração) ----------
create table if not exists public.config (
  chave text primary key,
  valor jsonb not null,
  atualizado_em timestamptz not null default now()
);
insert into public.config(chave, valor) values
 ('comissao', '{"atendente_valor":200,"corretor_pct":25,"meta_locacoes":5,"bonus_meta":50}'),
 ('repasse', '{"dias_apos_vencimento":10,"taxa_aniversario_pct":50,"cobrar_aniversario":true}'),
 ('cobranca', '{"multa_pct":10,"juros_mes_pct":1,"aviso_formal_dias":15}'),
 ('imobzi', '{"conta_financeira_id":null,"lancar_despesas":false}')
on conflict (chave) do nothing;

-- ---------- espelho do Imobzi ----------
create table if not exists public.locacoes (
  id text primary key,                 -- id da locação no Imobzi
  codigo text,
  imovel_codigo text,
  imovel text,
  proprietario text,
  proprietario_pix text,
  inquilino text,
  inquilino_whatsapp text,
  aluguel numeric(12,2) default 0,
  taxa_adm_pct numeric(6,3) default 10,
  taxa_1o_aluguel numeric(12,2) default 0,
  dia_vencimento int,
  dia_repasse int,                     -- null = vencimento + dias_apos_vencimento
  garantia text,
  inicio date,
  fim date,
  status text,
  raw jsonb,
  sincronizado_em timestamptz default now()
);

create table if not exists public.faturas (
  id text primary key,                 -- id da fatura no Imobzi
  locacao_id text references public.locacoes(id) on delete set null,
  competencia date,
  vencimento date,
  valor numeric(12,2),
  valor_pago numeric(12,2),
  pago_em date,
  status text,                         -- pending, paid, overdue, canceled, partially_paid…
  boleto_url text,
  raw jsonb,
  sincronizado_em timestamptz default now()
);
create index if not exists faturas_loc_venc on public.faturas(locacao_id, vencimento);

-- ---------- repasses (o que é lançado no CRM, nunca apagado pela sincronização) ----------
create table if not exists public.repasses (
  id uuid primary key default gen_random_uuid(),
  locacao_id text not null references public.locacoes(id) on delete cascade,
  competencia date not null,           -- primeiro dia do mês
  outros_creditos numeric(12,2) not null default 0,
  descontos numeric(12,2) not null default 0,
  descricao_descontos text,
  status text not null default 'pendente' check (status in ('pendente','repassado','nao_repassado','cancelado')),
  repassado_em date,
  nf_status text not null default 'pendente' check (nf_status in ('pendente','emitida','nao_se_aplica')),
  nf_numero text,
  obs text,
  atualizado_por uuid references auth.users(id),
  atualizado_em timestamptz not null default now(),
  unique (locacao_id, competencia)
);

-- ---------- cobrança ----------
create table if not exists public.cobrancas (
  id uuid primary key default gen_random_uuid(),
  locacao_id text references public.locacoes(id) on delete cascade,
  fatura_id text,
  etapa text not null default '1º aviso',
  canal text default 'whatsapp',
  mensagem text,
  obs text,
  por uuid references auth.users(id) default auth.uid(),
  em timestamptz not null default now()
);

-- ---------- contratos conquistados e comissões ----------
create table if not exists public.conquistados (
  id uuid primary key default gen_random_uuid(),
  locacao_id text references public.locacoes(id) on delete set null,
  tipo text not null default 'locacao' check (tipo in ('locacao','administracao','venda')),
  data date not null,
  codigo text,
  imovel text,
  cliente text,
  proprietario text,
  valor numeric(12,2) default 0,
  captacao text not null default 'imobiliaria' check (captacao in ('imobiliaria','corretor','atendente')),
  captado_por text,
  fechado_por text,
  comissao_manual text,                -- "300" ou "5%"; vazio = regra
  comissao_paga boolean not null default false,
  comissao_paga_em date,
  obs text,
  criado_em timestamptz not null default now()
);

-- ---------- contas e despesas da empresa ----------
create table if not exists public.contas (
  id uuid primary key default gen_random_uuid(),
  descricao text not null,
  fornecedor text,
  categoria text default 'Outros',
  valor numeric(12,2) not null,
  vencimento date not null,
  linha_digitavel text,
  status text not null default 'a_lancar' check (status in ('a_lancar','lancada','paga','cancelada')),
  pago_em date,
  recorrente boolean not null default false,
  origem_id uuid,                      -- conta fixa de onde foi gerada
  alternativa text,                    -- redução de custo
  valor_alternativa numeric(12,2),
  imobzi_transacao_id text,
  imobzi_erro text,
  boleto_path text,
  comprovante_path text,
  criado_por uuid references auth.users(id) default auth.uid(),
  criado_em timestamptz not null default now()
);
create index if not exists contas_venc on public.contas(vencimento);

-- ---------- manutenção ----------
create table if not exists public.manutencoes (
  id uuid primary key default gen_random_uuid(),
  locacao_id text references public.locacoes(id) on delete set null,
  data date not null default current_date,
  imovel text,
  titulo text not null,
  descricao text,
  status text not null default 'solicitada' check (status in ('solicitada','visita','aprovada','em_execucao','concluida','cancelada')),
  pagador text not null default 'a_definir' check (pagador in ('lar','proprietario','inquilino','a_definir')),
  prestador text,
  valor numeric(12,2),
  descontar_repasse boolean not null default false,
  competencia_desconto date,
  anexo_path text,
  trello_url text,
  criado_em timestamptz not null default now()
);

-- ---------- sincronização e auditoria ----------
create table if not exists public.sync_log (
  id bigint generated always as identity primary key,
  inicio timestamptz not null default now(),
  fim timestamptz,
  ok boolean,
  mensagem text,
  contagens jsonb
);

create table if not exists public.auditoria (
  id bigint generated always as identity primary key,
  tabela text, registro text, acao text, dados jsonb,
  por uuid default auth.uid(), em timestamptz not null default now()
);
create or replace function public.auditar() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.auditoria(tabela, registro, acao, dados)
  values (tg_table_name, coalesce((case when tg_op='DELETE' then old.id else new.id end)::text,''), tg_op,
          case when tg_op='DELETE' then to_jsonb(old) else to_jsonb(new) end);
  return coalesce(new, old);
end $$;
do $$ declare t text; begin
  foreach t in array array['repasses','cobrancas','conquistados','contas','manutencoes','config','perfis'] loop
    execute format('drop trigger if exists audita on public.%I; create trigger audita after insert or update or delete on public.%I for each row execute function public.auditar();', t, t);
  end loop;
end $$;

-- ---------- segurança (RLS) ----------
do $$ declare t text; begin
  foreach t in array array['perfis','config','locacoes','faturas','repasses','cobrancas','conquistados','contas','manutencoes','sync_log','auditoria'] loop
    execute format('alter table public.%I enable row level security;', t);
    execute format('drop policy if exists ler on public.%I; create policy ler on public.%I for select to authenticated using (public.meu_papel() is not null);', t, t);
  end loop;
end $$;

-- escrita por papel
drop policy if exists eu on public.perfis;
create policy eu on public.perfis for select to authenticated using (id = auth.uid());
drop policy if exists admin_perfis on public.perfis;
create policy admin_perfis on public.perfis for update to authenticated using (public.pode(array['admin'])) with check (public.pode(array['admin']));

drop policy if exists admin_config on public.config;
create policy admin_config on public.config for all to authenticated using (public.pode(array['admin'])) with check (public.pode(array['admin']));

do $$ declare t text; begin
  foreach t in array array['repasses','contas'] loop
    execute format('drop policy if exists escrever on public.%I; create policy escrever on public.%I for all to authenticated using (public.pode(array[''admin'',''financeiro''])) with check (public.pode(array[''admin'',''financeiro'']));', t, t);
  end loop;
  foreach t in array array['cobrancas','conquistados','manutencoes'] loop
    execute format('drop policy if exists escrever on public.%I; create policy escrever on public.%I for all to authenticated using (public.pode(array[''admin'',''financeiro'',''atendente''])) with check (public.pode(array[''admin'',''financeiro'',''atendente'']));', t, t);
  end loop;
end $$;
-- locacoes, faturas, sync_log, auditoria: só leitura no app; quem escreve é a sincronização (service role)

-- ---------- arquivos (boletos, comprovantes, anexos) ----------
insert into storage.buckets(id, name, public) values ('anexos','anexos', false) on conflict (id) do nothing;
drop policy if exists anexos_ler on storage.objects;
create policy anexos_ler on storage.objects for select to authenticated using (bucket_id = 'anexos' and public.meu_papel() is not null);
drop policy if exists anexos_gravar on storage.objects;
create policy anexos_gravar on storage.objects for insert to authenticated with check (bucket_id = 'anexos' and public.pode(array['admin','financeiro','atendente']));
