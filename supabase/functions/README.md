# Edge Functions

## Why
Browser calls to `https://jisho.org/api/...` fail with **CORS**.  
Japanese autofill goes through `jisho-proxy`.  
Vietnamese meaning / English term go through `card-ai-fill`.  
Japanese example sentences go through `example-search` (JMdict, then Tatoeba) and `example-ai` (Gemini).

## Deploy

```bash
cd my-vocabulary/my-vocabulary
npx supabase login
npx supabase link --project-ref tivtyjnxzbzrqqvhnnjo
npx supabase functions deploy jisho-proxy --project-ref tivtyjnxzbzrqqvhnnjo --yes
npx supabase functions deploy card-ai-fill --project-ref tivtyjnxzbzrqqvhnnjo --yes
npx supabase functions deploy pixabay-search --project-ref tivtyjnxzbzrqqvhnnjo --yes
npx supabase functions deploy pixabay-image --project-ref tivtyjnxzbzrqqvhnnjo --yes
npx supabase functions deploy tatoeba-search --project-ref tivtyjnxzbzrqqvhnnjo --yes
npx supabase functions deploy example-search --project-ref tivtyjnxzbzrqqvhnnjo --yes
npx supabase functions deploy example-ai --project-ref tivtyjnxzbzrqqvhnnjo --yes
npx supabase functions deploy password-reset --project-ref tivtyjnxzbzrqqvhnnjo --yes
```

Pixabay key:

```bash
npx supabase secrets set PIXABAY_API_KEY=your-key --project-ref tivtyjnxzbzrqqvhnnjo
```

Gemini key (free tier, for AI examples only):

```bash
npx supabase secrets set GEMINI_API_KEY=your-key --project-ref tivtyjnxzbzrqqvhnnjo
```

Also run:

- `supabase/card-media-migration.sql`
- `supabase/jmdict-examples-migration.sql`
- `supabase/password-reset-migration.sql`
- `supabase/season-effects-migration.sql`
- `supabase/background-color-migration.sql`
- `supabase/pitch-accent-migration.sql`
- `node scripts/import-jmdict-examples.mjs` with `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`

Re-import JMdict at least once a month.

## Test

```bash
curl "https://tivtyjnxzbzrqqvhnnjo.supabase.co/functions/v1/example-search?q=%E7%8C%AB&lang=ja&reading=%E3%81%AD%E3%81%93" \
  -H "apikey: YOUR_ANON_KEY" -H "Authorization: Bearer YOUR_ANON_KEY"
```
