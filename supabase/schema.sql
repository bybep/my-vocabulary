-- My Vocabulary — run this once in Supabase SQL Editor
-- Project Settings → SQL → New query → Paste → Run

create extension if not exists "pgcrypto";

-- ---------- Tables ----------
create table if not exists public.decks (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  title text not null,
  description text not null default '',
  language text not null default 'en', -- BCP-47 primary (en/ja/vi/und/…)
  language_label text not null default '', -- used when language = 'und'
  visibility text not null default 'private'
    check (visibility in ('private', 'public')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.cards (
  id uuid primary key default gen_random_uuid(),
  deck_id uuid not null references public.decks (id) on delete cascade,
  front text not null,
  back text not null,
  pronunciation text not null default '',
  part_of_speech text not null default '',
  example text not null default '',
  example_translation text not null default '',
  notes text not null default '',
  term text,
  reading text,
  meaning_vi text,
  term_en text,
  pos text,
  example_vi text,
  note text,
  image_path text,
  example_reading text,
  senses jsonb, -- [{pos, meaning, example, exampleReading, exampleVi}]
  example_source text,
  example_source_id text,
  example_source_url text,
  example_license text,
  example_owner text,
  example_translation_ai boolean not null default false,
  pitch_accent smallint[],
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Per-user progress (so shared decks don't overwrite each other)
create table if not exists public.card_progress (
  user_id uuid not null references auth.users (id) on delete cascade,
  card_id uuid not null references public.cards (id) on delete cascade,
  is_mastered boolean not null default false,
  last_studied_at timestamptz,
  primary key (user_id, card_id)
);

create table if not exists public.learning_history (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  deck_id uuid not null references public.decks (id) on delete cascade,
  type text not null check (type in ('quiz', 'flashcard')),
  total_questions int not null default 0,
  correct_answers int not null default 0,
  incorrect_answers int not null default 0,
  studied_at timestamptz not null default now()
);

create index if not exists decks_owner_idx on public.decks (owner_id);
create index if not exists decks_visibility_idx on public.decks (visibility);
create index if not exists cards_deck_idx on public.cards (deck_id);
create index if not exists history_user_idx on public.learning_history (user_id);
create index if not exists history_deck_idx on public.learning_history (deck_id);

-- One row per flashcard view. Needed to count 10 different cards in a local day.
create table if not exists public.study_log (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  card_id uuid not null references public.cards (id) on delete cascade,
  studied_at timestamptz not null default now()
);
create index if not exists study_log_user_studied_idx on public.study_log (user_id, studied_at);
create index if not exists study_log_card_idx on public.study_log (card_id);

-- ---------- Row Level Security ----------
alter table public.decks enable row level security;
alter table public.cards enable row level security;
alter table public.card_progress enable row level security;
alter table public.learning_history enable row level security;
alter table public.study_log enable row level security;

-- Decks: owner full access; anyone logged-in can read public decks
drop policy if exists "decks_select" on public.decks;
create policy "decks_select" on public.decks for select to authenticated
  using (owner_id = auth.uid() or visibility = 'public');

drop policy if exists "decks_insert" on public.decks;
create policy "decks_insert" on public.decks for insert to authenticated
  with check (owner_id = auth.uid());

drop policy if exists "decks_update" on public.decks;
create policy "decks_update" on public.decks for update to authenticated
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());

drop policy if exists "decks_delete" on public.decks;
create policy "decks_delete" on public.decks for delete to authenticated
  using (owner_id = auth.uid());

-- Cards: readable if deck is readable; writable only by deck owner
drop policy if exists "cards_select" on public.cards;
create policy "cards_select" on public.cards for select to authenticated
  using (
    exists (
      select 1 from public.decks d
      where d.id = deck_id and (d.owner_id = auth.uid() or d.visibility = 'public')
    )
  );

drop policy if exists "cards_insert" on public.cards;
create policy "cards_insert" on public.cards for insert to authenticated
  with check (
    exists (select 1 from public.decks d where d.id = deck_id and d.owner_id = auth.uid())
  );

drop policy if exists "cards_update" on public.cards;
create policy "cards_update" on public.cards for update to authenticated
  using (
    exists (select 1 from public.decks d where d.id = deck_id and d.owner_id = auth.uid())
  );

drop policy if exists "cards_delete" on public.cards;
create policy "cards_delete" on public.cards for delete to authenticated
  using (
    exists (select 1 from public.decks d where d.id = deck_id and d.owner_id = auth.uid())
  );

-- Progress: only own rows; card must be readable
drop policy if exists "progress_select" on public.card_progress;
create policy "progress_select" on public.card_progress for select to authenticated
  using (user_id = auth.uid());

drop policy if exists "progress_insert" on public.card_progress;
create policy "progress_insert" on public.card_progress for insert to authenticated
  with check (
    user_id = auth.uid()
    and exists (
      select 1 from public.cards c
      join public.decks d on d.id = c.deck_id
      where c.id = card_id and (d.owner_id = auth.uid() or d.visibility = 'public')
    )
  );

drop policy if exists "progress_update" on public.card_progress;
create policy "progress_update" on public.card_progress for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists "progress_delete" on public.card_progress;
create policy "progress_delete" on public.card_progress for delete to authenticated
  using (user_id = auth.uid());

-- History: only own rows; deck must be readable
drop policy if exists "history_select" on public.learning_history;
create policy "history_select" on public.learning_history for select to authenticated
  using (user_id = auth.uid());

drop policy if exists "history_insert" on public.learning_history;
create policy "history_insert" on public.learning_history for insert to authenticated
  with check (
    user_id = auth.uid()
    and exists (
      select 1 from public.decks d
      where d.id = deck_id and (d.owner_id = auth.uid() or d.visibility = 'public')
    )
  );

drop policy if exists "history_update" on public.learning_history;
create policy "history_update" on public.learning_history for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists "history_delete" on public.learning_history;
create policy "history_delete" on public.learning_history for delete to authenticated
  using (user_id = auth.uid());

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

-- Table privileges (RLS still controls which rows)
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on table public.decks to authenticated;
grant select, insert, update, delete on table public.cards to authenticated;
grant select, insert, update, delete on table public.card_progress to authenticated;
grant select, insert, update, delete on table public.learning_history to authenticated;
grant select, insert, delete on table public.study_log to authenticated;

-- Japanese examples. Also run supabase/jmdict-examples-migration.sql on existing projects.
alter table public.cards add column if not exists example_translation_ai boolean not null default false;

create table if not exists public.jmdict_examples (
  id bigint generated always as identity primary key,
  ent_seq text not null,
  forms text[] not null,
  readings text[] not null default '{}',
  surface text not null default '',
  sentence text not null,
  sentence_en text not null default '',
  gloss text not null default '',
  pos text not null default '',
  tatoeba_id text not null default '',
  char_len int not null default 0
);
create index if not exists jmdict_examples_forms_idx on public.jmdict_examples using gin (forms);
alter table public.jmdict_examples enable row level security;
revoke all on table public.jmdict_examples from anon, authenticated;

create table if not exists public.jmdict_import_meta (
  id int primary key default 1 check (id = 1),
  source_file text not null default '',
  imported_at timestamptz not null default now(),
  row_count int not null default 0
);
alter table public.jmdict_import_meta enable row level security;
revoke all on table public.jmdict_import_meta from anon, authenticated;

create table if not exists public.ai_example_usage (
  bucket text primary key,
  used int not null default 0
);
alter table public.ai_example_usage enable row level security;
revoke all on table public.ai_example_usage from anon, authenticated;

create or replace function public.consume_ai_example(p_bucket text, p_limit int)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  n int;
begin
  insert into public.ai_example_usage (bucket, used)
  values (p_bucket, 1)
  on conflict (bucket) do update
    set used = public.ai_example_usage.used + 1
  returning used into n;
  if n > p_limit then
    update public.ai_example_usage set used = used - 1 where bucket = p_bucket;
    return false;
  end if;
  return true;
end;
$$;
revoke all on function public.consume_ai_example(text, int) from public, anon, authenticated;

grant select, insert, update, delete on table public.jmdict_examples to service_role;
grant select, insert, update, delete on table public.jmdict_import_meta to service_role;
grant select, insert, update, delete on table public.ai_example_usage to service_role;
grant usage, select on sequence public.jmdict_examples_id_seq to service_role;
grant execute on function public.consume_ai_example(text, int) to service_role;

