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
