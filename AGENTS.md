<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## CampusPool workflow

The user has requested that every completed update to this website be committed and pushed to its GitHub repository. After relevant checks pass, review the diff, commit only intended source changes, and push without asking again. Never commit `.env.local`, secrets, tokens, node_modules, or build output. If GitHub access is unavailable, retain the local commit and clearly report that the push is pending. Do not force-push or overwrite unrelated remote changes.

The app allows only verified Google identities on the exact `anurag.edu.in` domain. Keep the database authorization boundary; the Google `hd` picker hint and browser checks are not sufficient. Google OAuth remains pending until the user configures their Supabase project and Google client. Never add a fake login to bypass this.

The canonical GitHub repository is `https://github.com/karthik2365/hetro` on branch `main`. Preserve the repository's existing visibility. Use this repository for future updates, not a newly created repository. If using the GitHub connector to publish commits, fetch and reconcile the resulting remote branch before the next local change.

The user explicitly authorized publishing this app's source code, tests, and setup guide to the PUBLIC `karthik2365/hetro` repository and pushing future updates there. This authorization does not include secrets or unrelated files.
