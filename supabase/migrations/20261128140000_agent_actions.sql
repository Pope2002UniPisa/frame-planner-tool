-- Registro di tutto ciò che fanno gli agenti AI (chat confermata e agenti programmati).
create table if not exists public.agent_actions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  source text not null check (source in ('chat', 'scheduler')),
  tool text not null,
  input jsonb not null default '{}'::jsonb,
  status text not null check (status in ('ok', 'errore', 'saltato')),
  result text,
  created_at timestamptz not null default now()
);
create index if not exists agent_actions_user_created_idx on public.agent_actions (user_id, created_at desc);

alter table public.agent_actions enable row level security;
-- L'utente vede il proprio registro e può aggiungere righe (lo fa agent-action con il suo token).
-- Niente update/delete: il registro non si ritocca.
create policy "agent_actions select own" on public.agent_actions
  for select to authenticated using (user_id = (select auth.uid()));
create policy "agent_actions insert own" on public.agent_actions
  for insert to authenticated with check (user_id = (select auth.uid()));

-- Preferenze degli agenti programmati, per utente.
create table if not exists public.agent_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  briefing_enabled boolean not null default true,
  briefing_email boolean not null default false,
  lead_followup_enabled boolean not null default true,
  lead_followup_days int not null default 7 check (lead_followup_days between 1 and 90),
  payment_reminder_enabled boolean not null default true,
  payment_reminder_days int not null default 14 check (payment_reminder_days between 1 and 180),
  updated_at timestamptz not null default now()
);
alter table public.agent_settings enable row level security;
create policy "agent_settings own" on public.agent_settings
  for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
