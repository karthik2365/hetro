# CampusPool

A responsive college bikepooling website for the Anurag community, built with Next.js, React, TypeScript, Tailwind CSS, and Supabase/PostgreSQL. Vercel deployment configuration is included.

**Google sign-in is implemented but not connected yet.** You must create your Supabase project and configure Google OAuth. There is no fake login or public access to student data. Start with [SETUP.md](SETUP.md).

## Run locally

```sh
npm ci
cp .env.example .env.local
# Add your Supabase URL and publishable key to .env.local after setup.
npm run dev
```

Open http://127.0.0.1:3000. Without environment variables, the public website renders and sign-in explains the missing setup. Restart the dev server after setting environment variables.

## Included

- Google account picker on each sign-in; only verified `@anurag.edu.in` Google identities receive database access.
- College ID derived from the verified email; no manual roll-number claiming.
- Search by direction, pickup/drop-off area, and date. All ride times are India time.
- Offer a free ride; one passenger per bike; driver declaration and helmet arrangement.
- Request, accept, decline, cancel, and complete rides.
- My rides with incoming requests and passenger bookings; refresh to see changes.
- Row Level Security, restricted database permissions, transactional booking functions, and a unique accepted-seat constraint.
- Session-scoped browser storage: refreshes stay signed in; a fresh browser session normally requires Google sign-in again. The browser's session restoration behavior may preserve sessionStorage. This is not a forced reauthentication on every page load.
- Privacy and community information, responsive navigation, native accessible dialogs, and error states.

## How it works

The Next.js app is exported as static pages. The static shell is public; private data lives in Supabase. Its authenticated API executes PostgreSQL functions that enforce college access, ownership, schedule conflicts, and seat availability on the server. No privileged database key is shipped to the browser. This avoids maintaining a second backend while preserving a real server-enforced security boundary.

This design is deployable on Vercel or another static host. It does not include Next.js server endpoints. A future Expo mobile app can use the same Supabase backend and RPC contracts.

## Project map

- `components/campus-pool.tsx`: homepage, signed-in ride UI, forms, and dialogs.
- `components/campus-art.tsx`: original SVG illustration.
- `app/auth/callback/page.tsx`: Google OAuth PKCE callback and access checks.
- `lib/supabase.ts`: public Supabase client and Google sign-in configuration.
- `lib/domain.ts`: exact domain validation, pickup points, types, India-time formatting.
- `supabase/migrations/001_campuspool.sql`: database, policies, auth hook, and booking functions.
- `tests/security.test.ts`: PostgreSQL-backed security and booking tests using PGlite.

## Checks

```sh
npm test
npm run typecheck
npm run build
```

Webpack is selected explicitly because the local managed environment restricts the process networking used by Turbopack. Next.js exports the production website to `out/`. `next start` does not serve a static export; use Vercel or a static server for `out/`.

## Before a real campus pilot

Complete OAuth/database setup and test with two real permitted accounts plus a personal Gmail account. Add an operator support/reporting contact, a retention/deletion policy, and any required driver eligibility process. The current driver check is a declaration, not a document review. Domain membership does not guarantee current student status: staff Google accounts on the same exact domain also qualify. Restrict to an authorized student roster if that is required.

Not included in this first version: chat, payments, live tracking, push notifications, an admin/reporting dashboard, document uploads, or automatic driver-document verification. The site is not affiliated with or endorsed by the university.
