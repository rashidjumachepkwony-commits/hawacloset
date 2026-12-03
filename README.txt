HAWA CLOSET — CLOUDFLARE SETUP

This repository contains the existing single-file storefront, a Cloudflare Pages
static-site build configured in `wrangler.toml`, a separate Cloudflare Worker
API configured in `wrangler.worker.toml`, and Supabase migrations.
Products are loaded from Supabase. Authorized store admins can add, edit, and
delete products, with photos uploaded to Supabase Storage. Orders and the other
business-suite records continue to use their existing browser-side storage.

Requirements
- Node.js 20 or newer and npm
- A Cloudflare account
- A Supabase project for the product API
- The GitHub repository connected to Cloudflare Pages for automatic deploys

Local development
1. Run `npm install`.
2. Copy `.dev.vars.example` to `.dev.vars` and fill in the Supabase project URL
   and keys, an authorized admin email, and the local origin. Keep `.dev.vars`
   private; it is excluded from Git. The service-role key must never be exposed
   in browser code.
3. Run `npm run worker:dev` to start the API at http://localhost:8787.
4. In another terminal, run `npm run pages:dev` to build and serve the site at
   http://localhost:8788.
5. Check `http://localhost:8787/api/health` and
   `http://localhost:8787/api/products`.

The local example permits the Pages development origin on the Worker. Set
`ALLOWED_ORIGINS` to the exact comma-separated storefront origins when deploying.
Do not use `*` for production.

Supabase
1. If not already applied, run `supabase/20240101_initial_schema.sql` in the
   Supabase SQL Editor to create the tables.
2. Apply `supabase/20261203140000_harden_rls.sql`, followed by
   `supabase/20261203162000_product_image_storage.sql`. The latter creates the
   public-read `product-images` bucket, restricted to JPEG, PNG, and WebP files
   up to 5 MB. Only the Worker can upload or delete images.
3. In Supabase Authentication, create an email/password user for the store
   owner. Use a unique, strong password and ensure the email is confirmed. Do
   not enable public sign-ups for this admin account.
4. The Worker checks admin identities against the `ADMIN_EMAILS` allowlist.
   Use the same email address as the Supabase Auth user.

Deploy the Worker
1. Run `npx wrangler login` and complete Cloudflare's browser authorization.
2. Run `npm run worker:deploy` from the repository root.
3. In Cloudflare Dashboard, open the `hawa-closet-worker` Worker and set these
   production variables under Settings > Variables and Secrets:
   - `SUPABASE_URL`: your Supabase project URL (Text).
   - `SUPABASE_ANON_KEY`: the Supabase anon/public key (Secret).
   - `SUPABASE_SERVICE_ROLE_KEY`: the legacy `service_role` secret key
     (Secret). This privileged key is needed for product writes and storage
     uploads; it must only exist in Worker secrets and must never be exposed to
     the browser or committed to Git.
   - `ADMIN_EMAILS`: comma-separated email allowlist for store administrators
     (Text). Start with only the owner's Supabase Auth email.
   - `ALLOWED_ORIGINS`: comma-separated exact storefront origins (Text), such
     as `https://hawacloset.pages.dev,https://hawacloset.startechafrica.co.ke`.
     Only include the custom domain once it points to Pages.
   Save and deploy the Worker after setting the variables/secrets.
4. Test `https://hawa-closet-worker.<your-workers-subdomain>.workers.dev/api/health`.
   It should return `"productManagementConfigured":true`.

Deploy the Pages site with Git integration
1. In Cloudflare Dashboard, open Workers & Pages and create a Pages application
   connected to the GitHub repository
   `rashidjumachepkwony-commits/hawacloset`.
2. Use the repository root as the project root and `master` as the production
   branch (confirm the branch name in GitHub before saving).
3. Set the build command to `npm run pages:build` and the build output directory
   to `dist`. Set the build environment's Node.js version to 20 or newer.
4. Save and let Cloudflare run the first build. Subsequent commits pushed to the
   connected branch trigger builds automatically; pull requests/branches can
   produce preview deployments depending on the project settings.
5. If the Pages URL changes, update the Worker `ALLOWED_ORIGINS` variable and
   redeploy it.

Git and deployment notes
- The configured Git remote is the GitHub repository above. These setup steps
  do not push or deploy code automatically from this local workspace.
- Review the working tree, then commit and push your intended changes to the
  production branch to trigger the Pages Git integration.
- The Worker is deployed separately with Wrangler using `wrangler.worker.toml`.
  Cloudflare Pages Git
  integration does not deploy this Worker automatically.
- Do not deploy the site from the repository root as a Pages output directory:
  the build script deliberately publishes only `dist/index.html` and
  `dist/_headers`, keeping Worker source, Git metadata, and local configuration
  out of the public site.

Current scope
- `/api/health`: reports whether the Worker has Supabase configuration without
  exposing credentials.
- `GET /api/products`: reads up to 100 public products from Supabase.
- Product writes and image upload/delete require the storage migration, the
  Worker secrets and admin allowlist above, and an authorized Supabase Auth
  account. The storefront's existing local order data and WhatsApp checkout
  behavior remain unchanged.
- Admin sign-in uses Supabase email/password. Access and refresh tokens are held
  in the current browser tab's session storage; sign out clears the session.
- Before syncing cloud products, the app preserves the prior browser catalogue
  under `hawa_legacy_products_backup_v1`. In the product editor, use the
  download-backup button to export that previous local catalogue if needed.
- In the Business Suite, open Products > Add product. Enter a product name,
  category, KSh price, stock quantity, comma-separated sizes and colour names,
  a description, and a JPEG/PNG/WebP photo (up to 5 MB). Example details:
  name “Quality Track Suit – 3pc Set”, price `3500`, sizes `4XL, 5XL, 6XL, 7XL`,
  colours as their actual names, and a description describing the set. Save the
  product; it is stored in Supabase and appears in the public catalogue.
