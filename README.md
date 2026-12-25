# My Vocabulary

Quizlet-style vocabulary app with **Supabase Auth + Database**.

- Login / logout (email + password)
- Create decks as **Private** (only you) or **Public** (anyone signed in can study)
- Only the owner can edit/delete a deck and its cards
- Mastery & quiz history are **per user** (shared decks don’t overwrite each other’s progress)

## 1. Create a Supabase project

1. Go to [https://supabase.com](https://supabase.com) → New project
2. Open **SQL Editor** → New query
3. Paste and run everything in `supabase/schema.sql`
4. Also run `supabase/profile.sql` (profiles + avatar storage + delete account)
5. Run `supabase/season-effects-migration.sql` if the profile table was created earlier
6. Run `supabase/background-color-migration.sql` if the profile table was created earlier
7. Run `supabase/pitch-accent-migration.sql` if the cards or profile table was created earlier
8. Run `supabase/speech-prefs-migration.sql` if the profile table was created earlier
9. Run `supabase/grants-fix.sql` if you see permission errors
10. Open **Authentication → Providers** → enable **Email**
   - For quick testing you can disable “Confirm email” under Auth → Providers → Email

## 2. Configure the app

1. Open **Project Settings → API**
2. Copy **Project URL** and **anon public** key
3. Paste them into `js/config.js`:

```js
window.APP_CONFIG = {
  SUPABASE_URL: 'https://xxxx.supabase.co',
  SUPABASE_ANON_KEY: 'eyJhbGciOi...'
};
```

## 3. Run locally

Open `index.html` via a local server (recommended):

```bash
# from this folder (my-vocabulary/my-vocabulary)
python -m http.server 8000
```

Visit http://localhost:8000 → Sign up → create decks.

## 4. Publish so others can use it

Supabase stores data/auth. Host the HTML somewhere public, for example:

### Option A — Netlify Drop (fastest)

1. Go to [https://app.netlify.com/drop](https://app.netlify.com/drop)
2. Drag the folder that contains `index.html` (this folder)
3. Share the Netlify URL

### Option B — Vercel / GitHub Pages

Upload the same static files. No build step needed.

### Auth redirect (optional)

If you enable email confirmation, add your site URL under  
**Authentication → URL Configuration → Site URL** (and Redirect URLs).

## Features

| Feature | Behavior |
|--------|----------|
| Private deck | Only owner sees it |
| Public deck | All logged-in users see & can study it |
| Edit / delete | Owner only |
| Mastered / stats | Saved per user |
| Sample decks | Sidebar button seeds Japanese + English decks for you |
| Export | Downloads your owned decks as JSON |

## Structure

- `index.html` – shell
- `css/style.css` – styles
- `js/config.js` – Supabase URL + anon key
- `js/storage.js` – Auth + DB
- `js/ui.js` – toasts, modals, forms
- `js/app.js` – screens & routing
- `supabase/schema.sql` – tables + RLS policies

## Security notes

- Never put the **service_role** key in the frontend — only the **anon** key.
- Row Level Security in `schema.sql` enforces private/public access.
