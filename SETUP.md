# Connect Google sign-in to CampusPool

The message “Google sign-in isn’t connected yet” means the website has no Supabase configuration. It does not mean your email was rejected. The following setup is required once; waiting does not activate it.

## 1. Create the Supabase project

1. Open https://supabase.com/dashboard and create a new project, for example `campuspool`.
2. Use a region close to your users. Store the database password privately; the frontend does not need it.
3. From the project's Connect dialog or API settings, copy the **Project URL** and **publishable key**. A legacy `anon` key also works.
4. Copy `.env.example` to `.env.local` in this project and fill in:

```dotenv
NEXT_PUBLIC_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=YOUR_PUBLISHABLE_KEY
```

These two values are designed for the browser. Never put a `service_role`/secret key, database password, Google client secret, or access token in a `NEXT_PUBLIC_` variable or GitHub.

## 2. Create the database and access rules

Open the Supabase SQL Editor and run **all** of `supabase/migrations/001_campuspool.sql` once in your new project. It creates the tables, policies, signup hook, and functions. It is a migration, not an idempotent script to rerun repeatedly.

If the SQL Editor reports `function "has_college_access" already exists`, stop rerunning the migration. It may already have succeeded on an earlier run. Check that `profiles`, `rides`, and `ride_requests` exist with RLS enabled, along with the functions and policies in the migration. An existing function alone does not prove the entire setup succeeded. Do not delete tables or disable RLS to resolve this error.

In **Authentication → Hooks**, select the **Before User Created** Postgres hook and choose `public.before_user_created`. Save/enable it. This rejects new accounts outside the exact domain and rejects non-Google signup.

In **Authentication → Sign In / Providers**, disable Email/password, Phone, Anonymous, and other providers. Keep only Google enabled once configured. Do not enable automatic identity-linking flows or add password login without reviewing the security model.

The Google `hd` parameter only helps the account picker. It is not the access restriction. Every database read/mutation also checks the trusted Google identity, confirmed email, exact domain, and Google session provider.

## 3. Create the Google OAuth client

1. Open https://console.cloud.google.com/ and select/create a project.
2. Open **Google Auth Platform** (or **APIs & Services → OAuth consent screen**).
3. Set the app name to CampusPool and provide your own support/developer email.
4. Choose **External** unless the project is actually managed inside the Anurag Google Workspace organization. You cannot make a personal Google Cloud project “Internal” to a college you do not administer.
5. During testing, add your college email and another consenting college tester as test users. Before wider use, follow Google's publishing/verification requirements.
6. Create an **OAuth client ID** of type **Web application**.
7. Set the authorized redirect URI to the exact callback URL shown in Supabase's Google provider settings. It normally looks like:

```text
https://YOUR_PROJECT_REF.supabase.co/auth/v1/callback
```

8. Copy the Google client ID and client secret into **Supabase → Authentication → Providers → Google**. Enable Google and save. Enter the secret directly in Supabase; do not send it in chat or commit it.

This app uses Supabase's redirected OAuth flow, not an embedded Google One Tap button. The Google redirect URI goes to Supabase; Supabase then redirects back to your website.

If Google says access is blocked by the university, the Workspace administrator may need to permit your OAuth client. The website cannot bypass that policy.

## 4. Set the website redirect URLs

In **Supabase → Authentication → URL Configuration**:

- For local testing, use `http://127.0.0.1:3000` as Site URL.
- Add `http://127.0.0.1:3000/auth/callback/` to Redirect URLs.
- If you use localhost instead, also add `http://localhost:3000/auth/callback/`.
- After deployment, set Site URL to the stable HTTPS production origin and add `https://YOUR_SITE/auth/callback/` to Redirect URLs.

Use exact trusted origins rather than broad wildcards. Keep OAuth in the same tab and on the same hostname: PKCE uses that tab's sessionStorage.

Restart `npm run dev` after filling `.env.local`. For a hosted build, set the two environment variables in the host and redeploy: Next.js embeds `NEXT_PUBLIC_` values at build time.

## 5. Check the real login flow

1. Click **Continue with Google**.
2. Select your real `@anurag.edu.in` college Google account.
3. Consent to basic profile/email sharing.
4. You should return to CampusPool with your college ID in the header and access to live rides.
5. Sign out and try a personal Gmail account. It must be denied. No ride data should load.
6. With two permitted users in separate browsers, post a future ride, request it, accept it, and confirm that My rides shows the reserved seat.
7. A third permitted user must not be able to reserve the same seat. Cancel the first booking and verify availability returns.

If you see “We could not verify college access”, check that the SQL migration was applied and the identity in Supabase was created through Google. Do not disable RLS to fix a login error. Check Google identity `email_verified` in the Auth dashboard if needed; do not share tokens or private identity records.

The example `24eg105p59@anurag.edu.in` is only a format example, not a pre-created account. Any verified Google email on the exact domain is eligible. No student roll-number pattern has been assumed.

## 6. Publish to Vercel and optionally connect GitHub

1. This project is already in the public repository https://github.com/karthik2365/hetro. Use that repository for updates. `.gitignore` excludes `.env.local`, build outputs, and dependencies.
2. In Vercel, import that repository as a new Next.js project. Alternatively, deploy the folder with Vercel's official CLI.
3. Use `npm run build`; the project is configured to export static pages to `out/`.
4. Add the two public Supabase environment variables in Vercel's project settings for the desired environment.
5. Deploy, set the stable production callback URL in Supabase, and test Google sign-in again on HTTPS.

GitHub connection and Vercel account authorization must be done using your own accounts. No paid services are required by the source code, but provider plan limits and terms apply.

## Official references

- Supabase Google OAuth: https://supabase.com/docs/guides/auth/social-sign-in/auth-google
- Supabase before-user-created hook: https://supabase.com/docs/guides/auth/auth-hooks/before-user-created-hook
- Supabase Row Level Security: https://supabase.com/docs/guides/database/postgres/row-level-security
- Next.js static export: https://nextjs.org/docs/app/guides/static-exports
