-- SMART PHONE HOUSE - Tabelle dell'Assistente AI (storico conversazioni e anteprime da confermare)
-- Eseguire una sola volta nel SQL Editor di Supabase, DOPO schema.sql.
-- Non modifica né cancella le tabelle esistenti (movements, inventory, expenses, monthly_targets).

create table if not exists public.assistant_conversations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null default 'Nuova conversazione' check (char_length(title) <= 120),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.assistant_messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  conversation_id uuid not null references public.assistant_conversations(id) on delete cascade,
  role text not null check (role in ('user','assistant')),
  content text not null check (char_length(content) <= 20000),
  created_at timestamptz not null default now()
);

create table if not exists public.assistant_actions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  conversation_id uuid not null references public.assistant_conversations(id) on delete cascade,
  message_id uuid references public.assistant_messages(id) on delete set null,
  kind text not null check (kind in ('sale','purchase','expense','inventory_add')),
  payload jsonb not null,
  status text not null default 'pending' check (status in ('pending','processing','confirmed','cancelled')),
  result_table text,
  result_id uuid,
  error text,
  created_at timestamptz not null default now(),
  decided_at timestamptz
);

create index if not exists assistant_conversations_user_updated_idx on public.assistant_conversations(user_id, updated_at desc);
create index if not exists assistant_messages_conversation_idx on public.assistant_messages(conversation_id, created_at);
create index if not exists assistant_actions_conversation_idx on public.assistant_actions(conversation_id);

alter table public.assistant_conversations enable row level security;
alter table public.assistant_messages enable row level security;
alter table public.assistant_actions enable row level security;

do $$
declare t text;
begin
  foreach t in array array['assistant_conversations','assistant_messages','assistant_actions'] loop
    execute format('drop policy if exists "single admin full access" on public.%I', t);
    execute format('create policy "single admin full access" on public.%I for all to authenticated using (public.is_sph_admin() and user_id = auth.uid()) with check (public.is_sph_admin() and user_id = auth.uid())', t);
  end loop;
end $$;

grant select, insert, update, delete on public.assistant_conversations, public.assistant_messages, public.assistant_actions to authenticated;
