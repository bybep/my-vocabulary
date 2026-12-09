-- Run this once in Supabase SQL Editor if you see "permission denied for table ..."
-- Safe to re-run.

grant usage on schema public to anon, authenticated;

grant select, insert, update, delete on table public.decks to authenticated;
grant select, insert, update, delete on table public.cards to authenticated;
grant select, insert, update, delete on table public.card_progress to authenticated;
grant select, insert, update, delete on table public.learning_history to authenticated;

-- anon has no table access (app requires login); RLS still protects authenticated users
revoke all on table public.decks from anon;
revoke all on table public.cards from anon;
revoke all on table public.card_progress from anon;
revoke all on table public.learning_history from anon;
