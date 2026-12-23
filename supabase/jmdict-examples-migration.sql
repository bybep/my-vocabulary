-- Japanese example sentences: JMdict lookup table + Gemini usage limits.
-- Safe to re-run. Run after schema.sql and card-media-migration.sql.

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
create index if not exists jmdict_examples_tatoeba_idx on public.jmdict_examples (tatoeba_id);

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
