# Amazon Ads Optimizer - GitHub Pages Static Edition

## Live site

```text
https://liudingliu21-jpg.github.io/amazon-ads-optimizer/
```

## Architecture

- React 19 + Vite static SPA.
- HashRouter for GitHub Pages deep links.
- Supabase browser client for Auth and RLS-protected data.
- GitHub Actions builds and deploys to GitHub Pages.
- Excel import/export runs in the browser.
- AI requests use the `analyze-ads` Supabase Edge Function when deployed.
- If the Edge Function is unavailable, deterministic rule analysis runs in the browser.

## GitHub configuration

Repository variable:

```text
VITE_SUPABASE_URL
```

Repository secret:

```text
VITE_SUPABASE_ANON_KEY
```

The Publishable Key is not stored in the repository.

## Supabase Auth URLs

Site URL:

```text
https://liudingliu21-jpg.github.io/amazon-ads-optimizer/
```

Redirect URL:

```text
https://liudingliu21-jpg.github.io/amazon-ads-optimizer/auth/callback
```

## Deploy the AI Edge Function

The function source is:

```text
supabase/functions/analyze-ads/index.ts
```

Deploy it with Supabase CLI after linking the correct project:

```powershell
npx supabase login
npx supabase link --project-ref fkigibbpjuukiluyottu
npx supabase functions deploy analyze-ads
```

Until the function is deployed, AI analysis automatically falls back to the local rule engine.

## Local development

Copy `.env.example` to `.env.local`, fill the public Supabase variables, then run:

```powershell
npm install
npm run dev
```
