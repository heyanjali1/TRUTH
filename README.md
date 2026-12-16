# India Research Excellence Index (Working Prototype)

An original national bibliometric intelligence platform prototype profiling researchers affiliated with Indian universities, institutes of national importance, and public research laboratories.

## What Is Included

- **Real Bibliometric Dataset (`OpenAlex CC0`)**: `1,442` deduplicated Indian researchers across `45` standardized Indian institutions and `25` research fields (`91.1%` ORCID coverage, `100%` state coverage).
- **Modular Data Pipeline (`scripts/pipeline/`)**:
  - `providers/openalex_provider.py`: Active CC0 data provider.
  - `providers/scopus_provider.py`: Modular Scopus adapter prepared for future commercial licensing.
  - `collect_india_researchers.py`: Collection, cleaning, deduplication, collision flagging, and preliminary field-aware ranking engine.
  - `import_to_supabase.py`: Bulk importer into Supabase PostgreSQL.
- **Database & Security (`supabase/migrations/001_initial_schema.sql`)**:
  - Normalized PostgreSQL tables with Row Level Security (RLS) and admin audit logging.
  - Dual-mode data repository (`src/lib/data/repository.ts`): Automatically reads live from Supabase PostgreSQL once configured, and seamlessly falls back to the processed OpenAlex snapshot (`data/processed/prototype_snapshot.json`) when running locally without Supabase keys.
- **All 11 Prototype Pages**:
  - `/` — Homepage & multi-mode search
  - `/directory` — Searchable & filterable Scientist Directory
  - `/researchers/[slug]` — Individual Scientist Profile with 10-year trend chart & publications
  - `/rankings` — Preliminary Career-Long & 5-Year Momentum Rankings
  - `/fields` & `/fields/[slug]` — Research Fields & Sub-Fields Explorer
  - `/institutions` & `/institutions/[slug]` — Institution Directory & Profiles
  - `/landscape` — India Research Landscape Analytics
  - `/methodology` — Transparent Methodology & Limitations
  - `/recognition` — Merit-Only Recognition Programme
  - `/admin` & `/admin/login` — Protected Admin Governance Portal

## Running Locally

1. Install dependencies (already installed if you used this workspace):
   ```bash
   npm install
   ```
2. Optional: Copy `.env.example` to `.env.local` and set `ADMIN_DEMO_PASSCODE` (for local admin sign-in) or your Supabase credentials.
3. Start the development server:
   ```bash
   npm run dev
   ```
4. Open [http://localhost:3000](http://localhost:3000) in your browser.

## Connecting Supabase PostgreSQL & Auth

1. Create a free project at [https://supabase.com](https://supabase.com).
2. Open **SQL Editor** in Supabase and run `supabase/migrations/001_initial_schema.sql`.
3. Copy your **Project URL**, **anon public key**, and **service_role key** (Project Settings → API) into `.env.local`.
4. Populate Supabase with the real OpenAlex dataset:
   ```bash
   python scripts/pipeline/import_to_supabase.py
   ```
5. Create an Admin user in Supabase **Authentication → Users**, then insert their `user_id` and `email` into `public.admin_users`.

## Deploying to Vercel & GitHub

1. Push this repository to GitHub.
2. Import the repository at [https://vercel.com](https://vercel.com).
3. Add the environment variables from `.env.example` in Vercel Project Settings.
4. Click **Deploy**.
