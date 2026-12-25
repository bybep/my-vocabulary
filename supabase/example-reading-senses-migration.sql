-- Example-sentence reading + multi-sense cards. Safe to re-run.
alter table public.cards add column if not exists example_reading text;
alter table public.cards add column if not exists senses jsonb;

-- Keep existing single-sense cards readable as one sense. Does not overwrite cards that already have senses.
update public.cards
set senses = jsonb_build_array(jsonb_build_object(
  'pos', coalesce(nullif(pos, ''), nullif(part_of_speech, ''), ''),
  'meaning', coalesce(nullif(meaning_vi, ''), nullif(back, ''), ''),
  'example', coalesce(example, ''),
  'exampleReading', coalesce(example_reading, ''),
  'exampleVi', coalesce(nullif(example_vi, ''), nullif(example_translation, ''), '')
))
where senses is null;
