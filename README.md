# Household-Manager

## Hearth

This app assumes the original household schema and one trusted household per Supabase project. Keep email confirmation enabled. Review existing Auth users before use. Removing an allowlist entry blocks new registration only. Existing accounts retain access until revoked.

1. Run household.sql once in Supabase SQL Editor after the original setup. It grants authenticated access under RLS, limits shared note policies, protects ownership and adds transactional recipe saving.
2. Under Authentication → URL Configuration, allow http://localhost:5173/ as a redirect URL. Set the Site URL to that address for local development or your actual HTTPS origin for hosting. Add the exact hosted redirect URL too.
3. With Node 22.12+ or Node 24, run npm ci then npm run dev. Open http://localhost:5173/ and request a sign-in link with an allowed address. Open it in the same browser. The tracked environment files contain only public browser configuration. Never use a service role key.
4. Run npm run build and serve dist/ on a static HTTPS host for access from both phones. Confirm both users see live grocery checks and only the author sees a private note.

npm run demo runs a separate browser-local sample dataset. Use a separate browser profile for testing. Pantry quantity zero means out of stock. Adding a recipe copies all ingredients without merging or subtracting inventory.

For the Chromium smoke test, serve the normal build on localhost port 4321 and a separate VITE_DEMO=true build on port 4322. Run node test.mjs with /usr/bin/chromium installed and a fresh browser context.
