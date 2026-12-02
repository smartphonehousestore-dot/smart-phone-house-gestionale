-- SMART PHONE HOUSE - schema Supabase
-- Eseguire nel SQL Editor del progetto Supabase.
-- Prima creare l'utente admin via Authentication > Users > Add user.
-- Email autorizzata: smartphonehousestore@gmail.com
create extension if not exists pgcrypto;

create table if not exists public.admin_allowlist (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text not null unique check (lower(email) = 'smartphonehousestore@gmail.com'),
  created_at timestamptz not null default now()
);

-- Aggiorna il vincolo anche se la tabella era stata creata con la vecchia email.
alter table public.admin_allowlist drop constraint if exists admin_allowlist_email_check;
alter table public.admin_allowlist add constraint admin_allowlist_email_check check (lower(email) = 'smartphonehousestore@gmail.com');

create or replace function public.is_sph_admin()
returns boolean language sql stable security definer
set search_path = public
as $$
  select exists (
    select 1 from public.admin_allowlist a
    where a.user_id = auth.uid()
      and lower(a.email) = lower(coalesce(auth.jwt()->>'email',''))
      and lower(a.email) = 'smartphonehousestore@gmail.com'
  );
$$;

create table if not exists public.movements (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id) on delete cascade,
 type text not null check (type in ('sale','purchase')),
 date date not null,
 product text not null,
 cost numeric(12,2) not null default 0 check(cost >= 0),
 amount numeric(12,2) not null check(amount >= 0),
 notes text not null default '',
 created_at timestamptz not null default now()
);
create table if not exists public.inventory (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id) on delete cascade,
 product text not null,
 quantity integer not null default 1 check(quantity >= 0),
 unit_cost numeric(12,2) not null default 0 check(unit_cost >= 0),
 expected_price numeric(12,2) not null default 0 check(expected_price >= 0),
 created_at timestamptz not null default now()
);
create table if not exists public.expenses (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id) on delete cascade,
 date date not null,
 category text not null,
 description text not null,
 amount numeric(12,2) not null check(amount >= 0),
 created_at timestamptz not null default now()
);

alter table public.admin_allowlist enable row level security;
alter table public.movements enable row level security;
alter table public.inventory enable row level security;
alter table public.expenses enable row level security;

drop policy if exists "admin allowlist read own" on public.admin_allowlist;
create policy "admin allowlist read own" on public.admin_allowlist
 for select to authenticated using (user_id = auth.uid() and public.is_sph_admin());

do $$
declare t text;
begin
 foreach t in array array['movements','inventory','expenses'] loop
   execute format('drop policy if exists "single admin full access" on public.%I',t);
   execute format('create policy "single admin full access" on public.%I for all to authenticated using (public.is_sph_admin() and user_id = auth.uid()) with check (public.is_sph_admin() and user_id = auth.uid())',t);
 end loop;
end $$;

grant usage on schema public to authenticated;
grant select on public.admin_allowlist to authenticated;
grant select,insert,update,delete on public.movements,public.inventory,public.expenses to authenticated;

-- Dopo aver creato l'utente in Authentication > Users con l'email autorizzata,
-- eseguire questa istruzione per abilitarlo come unico amministratore.
insert into public.admin_allowlist(user_id,email)
select id, email from auth.users
where lower(email) = 'smartphonehousestore@gmail.com'
on conflict (user_id) do update set email = excluded.email;
