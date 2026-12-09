# Edge Functions (autofill)

## Why
Browser calls to `https://jisho.org/api/...` fail with **CORS** (no `Access-Control-Allow-Origin`).  
Japanese autofill must go through `jisho-proxy`.  
Vietnamese meaning / English term go through `card-ai-fill` (OpenAI key stays in Supabase secrets).

## Deploy

```bash
cd my-vocabulary
npx supabase login
npx supabase link --project-ref tivtyjnxzbzrqqvhnnjo
npx supabase functions deploy jisho-proxy --project-ref tivtyjnxzbzrqqvhnnjo
npx supabase functions deploy card-ai-fill --project-ref tivtyjnxzbzrqqvhnnjo
```

Optional AI (for nghĩa tiếng Việt):

```bash
npx supabase secrets set OPENAI_API_KEY=sk-... --project-ref tivtyjnxzbzrqqvhnnjo
```

Without `OPENAI_API_KEY`, `card-ai-fill` still returns `term_en` from Jisho English glosses; `meaning_vi` stays empty.

## Test

```bash
curl "https://tivtyjnxzbzrqqvhnnjo.supabase.co/functions/v1/jisho-proxy?q=%E5%AE%B6%E6%97%8F" \
  -H "apikey: YOUR_ANON_KEY" -H "Authorization: Bearer YOUR_ANON_KEY"
```

Expect JSON with `"found": true, "reading": "かぞく"`.
