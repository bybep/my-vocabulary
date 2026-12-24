-- Temporary password reset tickets. Safe to re-run.
-- The raw temporary password is never stored here. Supabase Auth hashes it.

create table if not exists public.password_reset_tickets (
  user_id uuid primary key references auth.users (id) on delete cascade,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

alter table public.password_reset_tickets enable row level security;

drop policy if exists "password_reset_tickets_select_own" on public.password_reset_tickets;
create policy "password_reset_tickets_select_own" on public.password_reset_tickets
  for select to authenticated
  using (user_id = auth.uid());

revoke all on table public.password_reset_tickets from anon, authenticated;
grant select on table public.password_reset_tickets to authenticated;
grant select, insert, update, delete on table public.password_reset_tickets to service_role;

create or replace function public.find_auth_user_id(p_email text)
returns uuid
language sql
security definer
set search_path = auth, public
as $$
  select id from auth.users where lower(email) = lower(trim(p_email)) limit 1;
$$;

revoke all on function public.find_auth_user_id(text) from public, anon, authenticated;
grant execute on function public.find_auth_user_id(text) to service_role;
