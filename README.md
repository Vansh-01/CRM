# Regulars — Loyalty CRM for Delhi Cafes

A multi-tenant loyalty CRM built for small cafes (INR, `Asia/Kolkata` time, English).

> **Current status:** Phase 4 (Campaigns) complete. Phase 5 is next.

## Stack

- **Frontend:** Vite, React 18, TypeScript (strict), Tailwind CSS, React Router
- **Backend:** Supabase (Postgres, Auth, Row Level Security, Edge Functions)
- **Hosting:** Vercel (SPA rewrite configured in `vercel.json`)

## Local Setup

1. Install dependencies:
   ```bash
   npm install
   ```
2. Copy `.env.example` to `.env` and fill in your Supabase URL and **public anon key** (never put `SUPABASE_SERVICE_ROLE_KEY` in `.env`):
   ```bash
   cp .env.example .env
   ```
3. Apply the database migrations (`0001_phase1_core.sql`, `0002_phase2_rewards.sql`, `0003_phase3_crm.sql`, `0004_phase4_campaigns.sql`) and optional demo seed (`supabase/seed.sql`) using either:
   - **Local Supabase CLI (requires Docker):**
     ```bash
     supabase start
     supabase db reset
     ```
   - **Hosted Supabase project:** Run `0001` → `0004` in order in the SQL Editor. To quickly create two test cafes with owner logins, see `supabase/setup_test_cafes.sql`.
4. Deploy the Phase 1 Edge Functions (`public-cafe-info`, `public-signup`, `invite-staff`):
   ```bash
   supabase functions deploy public-cafe-info --no-verify-jwt
   supabase functions deploy public-signup --no-verify-jwt
   supabase functions deploy invite-staff
   ```
   Set the Edge Function secret for the invite redirect URL (optional locally):
   ```bash
   supabase secrets set PUBLIC_APP_URL=https://your-app.vercel.app
   ```
5. Start the dev server:
   ```bash
   npm run dev
   ```

## Demo Accounts (local `supabase/seed.sql` only)

| Email | Password | Role / Cafe |
| --- | --- | --- |
| `owner-a@demo.regulars.local` | `DemoPass123!` | Owner — `[DEMO] Hauz Khas Roast` |
| `staff-a@demo.regulars.local` | `DemoPass123!` | Staff — `[DEMO] Hauz Khas Roast` |
| `owner-b@demo.regulars.local` | `DemoPass123!` | Owner — `[DEMO] Khan Market Brew` |
| `admin@demo.regulars.local` | `DemoPass123!` | Super Admin |

## Scripts

- `npm run dev` — start Vite dev server
- `npm run typecheck` — strict TypeScript check
- `npm run build` — typecheck + production Vite build
- `npm test` — unit tests (`tests/unit`)
- `npm run test:integration` — Postgres/RLS security tests (requires `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`)

## Deploy to Netlify

1. Connect the GitHub repo in Netlify (`netlify.toml` configures `npm run build`, `dist`, and SPA redirects automatically).
2. Add Environment Variables in **Site configuration → Environment variables**:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
   *(Never add `SUPABASE_SERVICE_ROLE_KEY` to Netlify.)*
3. After deploy, add your Netlify URL to Supabase **Authentication → URL Configuration** (**Site URL** and **Redirect URLs**: `https://<your-site>.netlify.app/set-password`, `https://<your-site>.netlify.app/login`), and update the Edge Function secret:
   ```bash
   supabase secrets set PUBLIC_APP_URL=https://<your-site>.netlify.app ALLOWED_ORIGIN=https://<your-site>.netlify.app
   ```
