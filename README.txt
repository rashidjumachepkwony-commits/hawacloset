HAWA CLOSET — CLOUDFLARE SETUP

This repository contains the existing single-file storefront, a Cloudflare Pages
static-site build configured in `wrangler.toml`, a separate Cloudflare Worker
API configured in `wrangler.worker.toml`, and a Supabase migration.
The storefront still uses its existing browser-side application data. The
Worker currently provides a health endpoint and a public product-list endpoint;
it does not yet replace the storefront's local admin, order, or customer storage.

Requirements
- Node.js 20 or newer and npm
- A Cloudflare account
- A Supabase project for the product API
- The GitHub repository connected to Cloudflare Pages for automatic deploys

Local development
1. Run `npm install`.
2. Copy `.dev.vars.example` to `.dev.vars` and fill in the Supabase project URL
   and anon key. Keep `.dev.vars` private; it is excluded from Git.
3. Run `npm run worker:dev` to start the API at http://localhost:8787.
4. In another terminal, run `npm run pages:dev` to build and serve the site at
   http://localhost:8788.
5. Check `http://localhost:8787/api/health` and
   `http://localhost:8787/api/products`.

The local example permits the Pages development origin on the Worker. Set
`ALLOWED_ORIGINS` to the exact comma-separated storefront origins when deploying.
Do not use `*` for production.

Supabase
1. Apply `supabase/20261203140000_harden_rls.sql` to the Supabase project after
   the existing schema has been created. You can use the Supabase SQL Editor.
2. Configure `SUPABASE_URL` and `SUPABASE_ANON_KEY` as Worker variables.
   The Worker only reads public product fields and does not need a service-role
   key. Never put a Supabase service-role key in the storefront or this Worker.
3. The RLS migration allows public reads of products and denies public access to
   orders, customers, campaigns, and expenses.

Deploy the Worker
1. Run `npx wrangler login` and complete Cloudflare's browser authorization.
2. Run `npm run worker:deploy` from the repository root.
3. In Cloudflare Dashboard, open the `hawa-closet-worker` Worker and set these
   production variables under Settings > Variables and Secrets:
   - `SUPABASE_URL`: your Supabase project URL.
   - `SUPABASE_ANON_KEY`: your Supabase anon key.
   - `ALLOWED_ORIGINS`: your exact Pages production URL, for example
     `https://<your-pages-project>.pages.dev`. Add a custom domain only if one is
     configured. Save and deploy the Worker after changing variables.
4. Test `https://hawa-closet-worker.<your-workers-subdomain>.workers.dev/api/health`
   and `/api/products`.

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
- Product writes, orders, customer records, admin authentication, payments, and
  automated Facebook/TikTok/WhatsApp publishing are not implemented by this
  hosting setup. The storefront's existing local data and WhatsApp checkout
  behavior remain unchanged.
