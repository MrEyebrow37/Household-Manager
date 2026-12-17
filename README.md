# Household-Manager

## Hearth

This app assumes the original household schema and one trusted household per Supabase project. Keep email confirmation enabled. Review existing Auth users before use. Removing an allowlist entry blocks new registration only. Existing accounts retain access until revoked.

1. Run household.sql once in Supabase SQL Editor after the original setup. It grants authenticated access under RLS, limits shared note policies, protects ownership and adds transactional recipe saving.
2. Under Authentication → URL Configuration, allow http://localhost:5173/ as a redirect URL. Set the Site URL to that address for local development or your actual HTTPS origin for hosting. Add the exact hosted redirect URL too.
3. With Node 22.12+ or Node 24, run npm ci then npm run dev. Open http://localhost:5173/ and request a sign-in link with an allowed address. Open it in the same browser. Never use a service role key.
4. Run npm run build and serve dist/ on a static HTTPS host for access from both phones. Confirm both users see live grocery checks and only the author sees a private note.

npm run demo runs a separate browser-local sample dataset. Use a separate browser profile for testing. Pantry quantity zero means out of stock. Adding a recipe copies all ingredients without merging or subtracting inventory.

For the Chromium smoke test, serve the normal build on localhost port 4321 and a separate build with --mode demo on port 4322. Run node test.mjs with /usr/bin/chromium installed and a fresh browser context.

## Security update

Apply notes.sql then security.sql after household.sql for new installations. Keep hearth_private outside exposed schemas. Membership is checked on database access against verified email, active session and current allowlist. Removing an allowlist entry blocks future table reads/writes but does not erase data already viewed. Revoke sessions as well if a device is lost.

Use .env.local with VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY for development. Never use a privileged key in Vite. Run npm run demo for local-only examples. Use vite build --mode demo only for local smoke tests. Production builds require both settings. Preview deployments need separate configuration before use. Login links must open in the same browser profile as the request.

Do not store banking credentials or access tokens in this app. Financial data needs separate per-user access controls, mandatory strong authentication and a reviewed server-side integration before connecting any accounts.

## Notes organization

Run organize.sql once after security.sql. Folder owners manage their hierarchy and file their own notes. Household sharing applies to all descendants in addition to any direct note shares. Removing a folder requires deleting its subfolders first and leaves its notes unfiled. Only owners can pin, trash and restore notes. Recovery expires after 30 days, with an hourly pg_cron cleanup.

Serve a demo build on localhost port 4384 for node notes-test.mjs and node reorder-test.mjs. Use a fresh browser profile with demo data only.
