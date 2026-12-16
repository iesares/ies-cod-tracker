# IES COD Tracker

Private, responsive statistics platform starter for IES Esports.

## Included
- Next.js App Router + TypeScript starter UI
- Supabase PostgreSQL schema and Row Level Security policies
- IES-only organization model with all current/future teams
- Public-to-IES approved player statistics; restricted staff editing
- Match series and per-map records kept separate
- Hardpoint, Search & Destroy, and Hijack
- Weekly and seasonal MVP award tables
- Screenshot metadata and OCR review workflow tables
- Audit log for official record changes

## Important status
This is a runnable application scaffold and database migration, not a deployed service.
It does not yet include a live Supabase project, production authentication credentials,
OCR provider, or hosting deployment. Those require IES-owned accounts and configuration.

## Requirements
- Node.js 20+
- npm
- A Supabase project

## Setup
1. Create a Supabase project.
2. In Supabase SQL Editor, run `supabase/migrations/001_initial_schema.sql`.
3. Copy `.env.example` to `.env.local`.
4. Set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY`.
5. Install and run:

```bash
npm install
npm run dev
```

6. Open http://localhost:3000.

## First administrator
The migration creates the IES organization and role model, but deliberately does not
create a backdoor administrator. Create the first auth user in Supabase, then assign
the `owner` role to that user's UUID using the SQL Editor:

```sql
insert into public.user_roles (user_id, organization_id, role)
select '<AUTH_USER_UUID>', id, 'owner'
from public.organizations
where slug = 'ies';
```

Replace the placeholder with the real Supabase Auth user UUID.

## Roles
- `owner`: full organization control
- `admin`: manage teams, players, matches, reviews, awards and users
- `statistician`: enter matches and approve statistics
- `manager`: manage assigned teams and view organization statistics
- `player`: view approved organization statistics

## Data rules
- Player stats are stored per map.
- Series results are stored once per match.
- Only approved records feed official statistics and leaderboards.
- A player has one active IES team assignment at a time; historical roster memberships remain.
- Weekly MVP periods use explicit start/end dates and a unique award per period.
- Seasonal MVP awards are stored separately from weekly awards.

## Next implementation milestones
1. Connect Supabase Auth and replace the demo dashboard with authenticated data.
2. Add server-side match creation and validation.
3. Implement screenshot upload to a private storage bucket.
4. Integrate OCR extraction and human review.
5. Add computed leaderboard views and MVP scoring rules.
6. Add automated tests, backups, monitoring, and production deployment.
