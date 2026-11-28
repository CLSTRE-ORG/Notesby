# Changelog

All notable changes to **Notesby** are documented in this file.

Format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).
Versioning follows [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

---

## [Unreleased]

## [1.3.0] — 2026-11-28

### Added

- **Email subscriptions** — inline section and popup signup forms, `/subscribe/confirmed` page, subscriber list and CSV export in the admin portal, and editable copy under Settings → Subscription.
- **Settings portal split into pages** — Identity & Branding, PWA Icons, Reading Experience, Legal, SEO & Social, Analytics & Verification, and Subscription, with a settings dropdown.
- **Analytics & search verification** — optional Google Analytics 4 / Tag Manager IDs and Google, Bing, Pinterest and Yandex ownership tags.
- **Editable `robots.txt`** — served dynamically from Settings with presets (default, block AI crawlers) and a safe default that keeps `/api/media/` crawlable.
- **Dynamic `/sitemap.xml`** — always lists current published notes on the configured domain (`/sitemap-index.xml` remains as an alias).
- **Staging protection** — non-production hosts (`APP_ENV=staging`, Cloud Run services named `*staging*`, `*.run.app`, localhost, unknown hosts) are never indexable: `X-Robots-Tag`, `<meta robots>`, forced `Disallow: /` robots.txt and no sitemap.
- **Shared rate limiting** — PostgreSQL-backed (`rate_limits` table, no Redis) limits for sign-in, setup, signup and uploads, consistent across Cloud Run instances.
- **`APP_ENV`, `INDEXABLE_HOSTS`, `TRUSTED_PROXY_HOPS`** environment variables (see `docs/deployment.md`).
- **`GETTING_STARTED.md`** — plain-language guide with screenshots for local setup, Google Cloud deploy, the setup wizard, the studio, settings, staging vs. production, backups and troubleshooting.
- **Demo database** — `pnpm run demo:setup` builds a separate, fully fictional sample publication (notes, draft, subscribers) for trying the portal and capturing documentation screenshots; see `docs/demo-data.md`.
- **`pnpm db:init`**, `db:create-admin` and a Drizzle migration runner; changelog integrity check in `pnpm validate`.

### Changed

- **Framework upgrade** — Astro 5 → **Astro 7**, `@astrojs/node` 11, `@astrojs/mdx` 8; Node.js **22.12+** required (`.nvmrc` and `engines` added). The container now runs as the unprivileged `node` user.
- **Homepage showcase** — optional generic callout ("industry gateway") with a headline, call-to-action and image, managed under Settings → Subscription.
- **Database** — indexes on sessions and notes, connection recycling and a 15 s statement timeout.
- **API is default-deny** — every `/api/*` route requires a session unless explicitly allow-listed in middleware; request paths are normalised before guard checks; a CSP baseline (`frame-ancestors`, `form-action`) and short CDN caching of public pages were added.
- **Password policy** — minimum is now **12 characters**, maximum **72 bytes** (bcrypt ignores anything longer) for setup and CLI scripts. Existing passwords keep working.
- **Sign-in throttling** — blocks an IP + email pair after 5 failures (15 min) and only _slows_ an account under distributed attack, so an attacker cannot lock the real admin out.
- **Sign Out** is now a `POST` form (a plain `GET` returns `405`).
- **Cloud Build** files use `--update-env-vars` (merge) instead of `--set-env-vars` (replace) and set `APP_ENV`.
- **Database baseline** — Drizzle migrations are consolidated into a single baseline (`0000`), including all columns above.
- **Sessions** are stored as SHA-256 hashes. **Existing sessions are invalidated once; sign in again after upgrading.**
- Settings values are validated server-side (types, lengths, `http(s)`/relative URLs only).

### Security

- Fixed stored XSS: raw HTML and `javascript:`/`data:` links in Markdown are now neutralised everywhere notes and legal pages render, and in the editor preview.
- Password reset (`pnpm rescue:admin`) now revokes every active session for that account.
- Request bodies are read with a streaming hard cap, so chunked uploads cannot exhaust memory.
- Fixed `</script>` breakout in JSON-LD structured data.
- Uploads are validated by content (magic bytes); SVGs containing scripts, handlers or external references are rejected; client filename and MIME are ignored; media responses are `nosniff` and sandboxed; wildcard CORS removed.
- CSRF protection for all state-changing requests (same-origin check in middleware).
- Sign-in is timing-equalised against account enumeration and rate-limited.
- Setup is atomic (advisory lock) so concurrent requests cannot create two admins; unauthenticated upload/setup no longer fail open during a database outage.
- Internal error details are no longer returned to clients; the setup health probe reveals nothing after setup.
- CSV export neutralises spreadsheet formula injection.

### Fixed

- Invalid note IDs returned `500`; they now return `400`. Concurrent slug collisions no longer error.
- Missing notes now return a real `404` page instead of an error.
- Local GCS emulator was lost after a module reload (health check reported storage down).
- Password-reset page no longer claims an email was sent; it shows the CLI recovery steps.
- Removed dead `MAGIC_LINK` / `VERIFY` / `RESET_PASSWORD` API route constants.
- Build-time sitemap that listed `/admin/` pages and the placeholder domain.

### Removed

- `@astrojs/sitemap` dependency (replaced by the dynamic sitemap).

---

## [1.2.0] — 2026-09-20

### Highlights

This is a major milestone release transforming Notesby from a pure static publisher into a
**full-stack Sovereign Cloud Publishing Engine** with a database-backed admin portal, Google Cloud
Storage media pipeline, and a turnkey 1-click GCP deployment system.

---

### Added — Sovereign Cloud Deployment System

- **`scripts/setup-gcp.sh`** — Interactive Cloud Shell provisioning script. Provisions Cloud SQL
  (`db-f1-micro`), GCS media bucket, Secret Manager secrets, Cloud Run service, and DB migrations
  in under 4 minutes. Zero local tooling required.
- **`cloudbuild.yaml`** — Updated with Secret Manager secret injection (`--update-secrets`), Cloud
  SQL sidecar connection, and a post-deploy step that prints the live URL + setup wizard link.
- **`docs/deployment.md`** — New "1-Click Cloud Shell Deploy" section with full GCP provisioning
  flow, wizard steps table, and GitOps/Terraform alternatives.

---

### Added — 5-Step Guided Setup Wizard (`/setup`)

- **Step 1 — Cloud Connection**: Real-time DB + GCS health check cards with ✅/❌ live state,
  "Retry" button, and Cloud Shell tip box. "Continue" is gated until both services pass.
- **Step 2 — Publication Identity**: Publication title, author name, short bio (live character
  counter), and canonical domain URL.
- **Step 3 — Admin Account**: Email, password with show/hide eye toggle, 5-level password strength
  meter, confirm-match error.
- **Step 4 — Branding (optional)**: Avatar photo upload (routes to GCS via `/api/upload`), live
  preview, "Skip for now" bypass.
- **Step 5 — Launch**: Summary review card of all entered settings → "Launch My Publication →" CTA
  → claims publication and redirects to Studio.
- Animated step progress bar + step-dot indicator at top.
- Smooth `panel-enter` slide-in transition between steps. Step locking — each step validates before
  the next unlocks.

---

### Added — Health Check API

- **`GET /api/setup/health`** — Real-time connectivity probe used by wizard Step 1. Checks
  PostgreSQL (`siteSettings` table read) and GCS bucket existence. Returns
  `{ db, storage, alreadySetup, errors }`.

---

### Added — Google Cloud Storage (GCS) Media Pipeline

- **`src/lib/storage.ts`** — GCS client with `fake-gcs-server` local emulator support and
  production Cloud Run ADC. Auto-creates bucket if missing. Graceful fallback to `public/uploads/`.
- **`docker-compose.yml`** — Added `notesby_storage` service (`fsouza/fake-gcs-server:latest`,
  port 4443) and `notesby_storage_data` named volume.
- **`/api/upload`** — Authenticated image upload endpoint with magic-byte MIME validation, 5 MB
  limit, and collision-free naming. Routes to GCS in all environments.

---

### Added — Full Admin Portal (Zen Studio)

- **`/admin`** — Dashboard with post counts, quick actions, and publication status.
- **`/admin/editor/[id]`** — Distraction-free Zen Studio editor with slash commands (`/h2`,
  `/quote`, `/code`, `/image`), live word count, reading time, auto-save draft, and one-click
  publish.
- **`/admin/settings`** — Sovereign configuration portal: Identity & Branding, PWA Icons, Reading
  Experience, Legal & Compliance, SEO & Social — all editable from the UI without code changes.
- **`/admin/login`**, **`/admin/reset-password`** — Full session authentication with bcrypt + 30-day
  cookie.

---

### Added — Database Layer

- **Drizzle ORM** + **PostgreSQL** schema: `users`, `sessions`, `siteSettings`, `notes` tables.
- **`/api/auth/setup`** — Setup endpoint extended to persist `authorBio`, `domain`, `avatarUrl`.
- **`scripts/rescue-admin.ts`** — Emergency admin recovery CLI tool.
- **`scripts/clean.ts`** — Platform cleanup engine with `--cache`, `--deps`, `--uploads`, `--all`
  flags.
- **`scripts/setup-env.ts`** — Automatic `.env` hydration from `.env.local` with safe defaults.
- **`scripts/validate.ts`** — 8-check platform integrity suite (config, routes, content, SCSS,
  imports, Astro, TypeScript, Prettier).

---

### Added — Design System

- **SCSS Abstracts** (`src/styles/abstracts/`) — Centralized `_variables.scss`, `_mixins.scss`,
  `_index.scss` with full design token coverage (brand colors, typography scale, spacing, shadows,
  breakpoints).
- **UI Component Library** (`src/components/ui/`) — `Button`, `Input`, `Textarea`, `FormField`,
  `FormError`, `HelperText`, `LegalNotice` reusable primitives.
- **`src/components/Icon.astro`** — Unified SVG icon component replacing all inline emoji/icon
  usage.
- **`src/components/SEO.astro`** — Centralized SEO/meta/JSON-LD component.
- **`src/components/PortalToast.astro`** — Admin toast notification system.
- **`src/components/WritingGuideModal.astro`** — In-editor slash command reference modal.

---

### Added — Content & Pages

- **`/rss.xml`** — Full RSS 2.0 feed with reading time and category metadata.
- **`/manifest.webmanifest`** — PWA web app manifest.
- **`/ai-policy`** — AI content scraping policy page.
- **Category Slider** — Horizontal swipeable category filter on homepage.

---

### Added — Documentation

- `docs/authoring-guide.md` — Full writer's guide for Zen Studio.
- `docs/configuration.md` — `notes.config.ts` configuration reference.
- `docs/deployment.md` — 1-Click Cloud Shell + GitOps + manual deployment guide.
- `docs/operations.md` — Docker, CLI commands, env management, DB operations reference.
- `docs/storage.md` — GCS emulator setup and production media guide.
- `docs/studio-guide.md` — Zen Studio editor feature reference.
- `docs/upstream-sync.md` — Guide for downstream forks syncing upstream updates.
- `SECURITY.md` — Responsible disclosure policy.

---

### Changed

- **Framework** — Notesby is now a **hybrid SSR application** (`@astrojs/node` adapter) with
  dynamic admin/API routes and statically pre-rendered reader-facing pages. Previously fully static.
- **`astro.config.mjs`** — Switched from `output: "static"` to `output: "hybrid"` with
  `@astrojs/node` server adapter.
- **`notes.config.ts`** — Extended `NotesConfig` interface with `siteLogo`, `siteLogoDark`,
  `appleTouchIcon`, `ogImage` fields.
- **`BaseLayout.astro`** — Added `hideNav` / `hideFooter` props, dark/light theme CSS custom
  properties, and PWA meta tags.
- **`Dockerfile`** — Multi-stage Node.js build (replaces single-stage Nginx Alpine). Serves via
  `node ./dist/server/entry.mjs` on port 8080.
- **`cloudbuild.yaml`** — Added Secret Manager injection, Cloud SQL connection, `_DB_INSTANCE`
  substitution variable, and post-deploy URL printer.

---

### Fixed

- GCS SDK `STORAGE_EMULATOR_HOST` path prefix override — cleared env var before SDK init to
  preserve `/storage/v1` routing against `fake-gcs-server`.
- RSS icon brand orange color regression in dark/light mode.
- Card hover elevation shadow and category slider border clipping.
- Nginx port 8080 redirect loop and missing trailing slash on note links.
- Docker pnpm version pinning for reproducible container builds.

---

### Infrastructure — v1.2.0

| Layer     | Technology            | Version                     |
| :-------- | :-------------------- | :-------------------------- |
| Framework | Astro (hybrid SSR)    | 5.18.x                      |
| Adapter   | @astrojs/node         | 9.5.x                       |
| ORM       | Drizzle ORM           | 0.45.x                      |
| Database  | PostgreSQL            | 16 (local) / 15 (Cloud SQL) |
| Storage   | @google-cloud/storage | 8.2.x                       |
| Auth      | bcryptjs              | 3.x                         |
| Styling   | Vanilla SCSS          | —                           |
| Runtime   | Node.js               | 22 Alpine                   |
| Container | Docker multi-stage    | —                           |
| CI/CD     | Google Cloud Build    | —                           |

---

## [1.0.0] — 2026-09-17

### Added — Initial Release

- Initial open-source release of Notesby static publishing platform.
- MDX content collections with Zod schema validation.
- Horizontal note card sliders by category (Essays, Op-Eds, Field Notes).
- CLSTRE brand blue (`#075aaa`) design system.
- Google Cloud Run deployment with Nginx Alpine container.
- `cloudbuild.yaml` CI/CD pipeline.
- RSS 2.0 feed, dark/light mode toggle, reading time calculation.
- Responsive editorial typography (Newsreader serif headings, Inter sans body).
- `SECURITY.md`, `LICENSE` (MIT), upstream sync documentation.

---

[Unreleased]: https://github.com/CLSTRE-ORG/Notesby/compare/v1.3.0...HEAD
[1.3.0]: https://github.com/CLSTRE-ORG/Notesby/compare/v1.2.0...v1.3.0
[1.2.0]: https://github.com/CLSTRE-ORG/Notesby/compare/v1.0.0...v1.2.0
[1.0.0]: https://github.com/CLSTRE-ORG/Notesby/releases/tag/v1.0.0
