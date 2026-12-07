-- =====================================================================
-- DM Comex · schema do Supabase
-- Rode este arquivo inteiro em: Supabase Dashboard → SQL Editor → New query.
-- Idempotente: pode ser executado mais de uma vez sem perder dados.
-- =====================================================================

create extension if not exists pgcrypto;

create table if not exists public.negotiations (
  id uuid primary key default gen_random_uuid(),
  titulo text not null,
  cliente text,
  referencia text,
  data date,
  status text not null default 'rascunho'
    check (status in ('rascunho', 'enviada', 'aprovada', 'perdida')),
  itens_count integer not null default 0,
  total_venda numeric(14, 2) not null default 0,
  payload jsonb not null default '{}'::jsonb,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists negotiations_updated_idx
  on public.negotiations (updated_at desc);

-- updated_at automático ------------------------------------------------
create or replace function public.touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_negotiations_touch on public.negotiations;
create trigger trg_negotiations_touch
before update on public.negotiations
for each row execute function public.touch_updated_at();

-- cadastro de NCM (global, separado das negociações) --------------------
create table if not exists public.ncms (
  id uuid primary key default gen_random_uuid(),
  codigo text not null unique,
  descricao text not null default '',
  descricao_completa text,
  ii numeric(7, 3) not null default 0,
  ipi numeric(7, 3) not null default 0,
  pis numeric(7, 3),
  cofins numeric(7, 3),
  icms numeric(7, 3),
  fonte text,
  busca text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists ncms_codigo_idx on public.ncms (codigo);

drop trigger if exists trg_ncms_touch on public.ncms;
create trigger trg_ncms_touch
before update on public.ncms
for each row execute function public.touch_updated_at();

-- migração para catálogo oficial + overrides de PIS/COFINS/ICMS ----------
alter table public.ncms alter column pis drop not null;
alter table public.ncms alter column cofins drop not null;
alter table public.ncms alter column icms drop not null;
alter table public.ncms add column if not exists descricao_completa text;
alter table public.ncms add column if not exists fonte text;
alter table public.ncms add column if not exists busca text;

create extension if not exists pg_trgm;

create or replace function public.ncms_set_busca()
returns trigger
language plpgsql
as $$
begin
  new.busca := lower(
    coalesce(new.codigo, '') || ' ' ||
    regexp_replace(coalesce(new.codigo, ''), '\D', '', 'g') || ' ' ||
    coalesce(new.descricao, '') || ' ' ||
    coalesce(new.descricao_completa, '')
  );
  return new;
end;
$$;

drop trigger if exists trg_ncms_busca on public.ncms;
create trigger trg_ncms_busca
before insert or update of codigo, descricao, descricao_completa on public.ncms
for each row execute function public.ncms_set_busca();

update public.ncms
set busca = lower(
  coalesce(codigo, '') || ' ' ||
  regexp_replace(coalesce(codigo, ''), '\D', '', 'g') || ' ' ||
  coalesce(descricao, '') || ' ' ||
  coalesce(descricao_completa, '')
)
where busca is null;

create index if not exists ncms_busca_trgm_idx on public.ncms using gin (busca gin_trgm_ops);

-- Depois deste schema, importe o catálogo oficial:
--   execute supabase/ncms-catalogo.sql
--   ou, se o editor travar, as partes ncms-catalogo-parte1..4.sql em ordem.

-- cadastro de clientes --------------------------------------------------
create table if not exists public.clients (
  id uuid primary key default gen_random_uuid(),
  nome text not null unique,
  documento text,
  contato text,
  email text,
  telefone text,
  observacoes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists clients_nome_idx on public.clients (nome);

drop trigger if exists trg_clients_touch on public.clients;
create trigger trg_clients_touch
before update on public.clients
for each row execute function public.touch_updated_at();

-- vínculos da negociação com cliente e NCM ------------------------------
alter table public.negotiations
  add column if not exists cliente_id uuid references public.clients(id) on delete set null;
alter table public.negotiations
  add column if not exists ncm_codigos text[] not null default '{}'::text[];

-- segurança ------------------------------------------------------------
alter table public.negotiations enable row level security;

drop policy if exists "equipe le" on public.negotiations;
create policy "equipe le"
  on public.negotiations for select
  to authenticated
  using (true);

drop policy if exists "equipe cria" on public.negotiations;
create policy "equipe cria"
  on public.negotiations for insert
  to authenticated
  with check (auth.uid() is not null);

drop policy if exists "equipe edita" on public.negotiations;
create policy "equipe edita"
  on public.negotiations for update
  to authenticated
  using (true)
  with check (true);

drop policy if exists "equipe exclui" on public.negotiations;
create policy "equipe exclui"
  on public.negotiations for delete
  to authenticated
  using (true);

grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on public.negotiations to authenticated;

-- segurança do cadastro de NCM -----------------------------------------
alter table public.ncms enable row level security;

drop policy if exists "ncms le" on public.ncms;
create policy "ncms le"
  on public.ncms for select
  to authenticated
  using (true);

drop policy if exists "ncms cria" on public.ncms;
create policy "ncms cria"
  on public.ncms for insert
  to authenticated
  with check (auth.uid() is not null);

drop policy if exists "ncms edita" on public.ncms;
create policy "ncms edita"
  on public.ncms for update
  to authenticated
  using (true)
  with check (true);

drop policy if exists "ncms exclui" on public.ncms;
create policy "ncms exclui"
  on public.ncms for delete
  to authenticated
  using (true);

grant select, insert, update, delete on public.ncms to authenticated;

-- NCMs iniciais (edite à vontade no cadastro do app) --------------------
insert into public.ncms (codigo, descricao, ii, ipi, pis, cofins, icms) values
  ('6910.10.00', 'Vasos sanitários de porcelana', 16.2, 0, 2.1, 9.65, 0),
  ('6910.90.00', 'Outros artigos de cerâmica para usos sanitários', 16.2, 0, 2.1, 9.65, 0),
  ('7324.90.00', 'Outros artigos de ferro ou aço para uso doméstico', 14, 0, 2.1, 9.65, 18),
  ('8481.80.99', 'Outros dispositivos para tubos, caldeiras e similares', 12.6, 5, 2.1, 9.65, 18),
  ('8413.70.90', 'Outras bombas centrífugas', 12.6, 5, 2.1, 9.65, 18),
  ('9403.60.00', 'Outros móveis de madeira', 14, 5, 2.1, 9.65, 18),
  ('3922.10.00', 'Banheiras, boxes e lavatórios de plástico', 14, 0, 2.1, 9.65, 18),
  ('8536.50.90', 'Outros interruptores e tomadas', 12.6, 5, 2.1, 9.65, 18)
on conflict (codigo) do nothing;

-- segurança do cadastro de clientes ------------------------------------
alter table public.clients enable row level security;

drop policy if exists "clients le" on public.clients;
create policy "clients le" on public.clients for select to authenticated using (true);
drop policy if exists "clients cria" on public.clients;
create policy "clients cria" on public.clients for insert to authenticated with check (auth.uid() is not null);
drop policy if exists "clients edita" on public.clients;
create policy "clients edita" on public.clients for update to authenticated using (true) with check (true);
drop policy if exists "clients exclui" on public.clients;
create policy "clients exclui" on public.clients for delete to authenticated using (true);

grant select, insert, update, delete on public.clients to authenticated;

-- clientes iniciais -----------------------------------------------------
insert into public.clients (nome, documento, contato, email, telefone, observacoes) values
  ('Canal da Obra', '', '', '', '', '')
on conflict (nome) do nothing;

-- ping de atividade (mantém o projeto free acordado) -------------------
create or replace function public.keep_alive()
returns timestamptz
language sql
security definer
set search_path = public
as $$
  select now();
$$;

revoke all on function public.keep_alive() from public;
grant execute on function public.keep_alive() to anon, authenticated;
