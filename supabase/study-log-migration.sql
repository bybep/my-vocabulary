-- Study log for daily unique flashcards. Safe to re-run.
-- learning_history stores only a per-session card count, and card_progress keeps
-- the latest study time, so neither can count 10 different cards on a past day.
-- Quiz days still come from learning_history. Older flashcard days are estimated
-- from session totals until study_log rows exist.

create table if not exists public.study_log (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  card_id uuid not null references public.cards (id) on delete cascade,
  studied_at timestamptz not null default now()
);

create index if not exists study_log_user_studied_idx on public.study_log (user_id, studied_at);
create index if not exists study_log_card_idx on public.study_log (card_id);

alter table public.study_log enable row level security;

drop policy if exists "study_log_select" on public.study_log;
create policy "study_log_select" on public.study_log for select to authenticated
  using (user_id = auth.uid());

drop policy if exists "study_log_insert" on public.study_log;
create policy "study_log_insert" on public.study_log for insert to authenticated
  with check (
    user_id = auth.uid()
    and exists (
      select 1
      from public.cards c
      join public.decks d on d.id = c.deck_id
      where c.id = card_id
        and (d.owner_id = auth.uid() or d.visibility = 'public')
    )
  );

drop policy if exists "study_log_delete" on public.study_log;
create policy "study_log_delete" on public.study_log for delete to authenticated
  using (user_id = auth.uid());

grant select, insert, delete on table public.study_log to authenticated;
