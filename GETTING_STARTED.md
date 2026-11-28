# Getting Started with Notesby

## 1. What you get

Notesby is a calm, open-source publishing platform built for essays, op-eds, and short field notes. You write in a clean browser editor with live typography, automatic tables of contents, and built-in email subscriptions — with zero cookie banners or tracking scripts by default. Because you run it in your own database and cloud account, you own every word, image, and subscriber email.

![Notesby reader home page showing The Quiet Desk by Jane Doe](docs/images/reader-home.png)

### The reader experience

Your readers get a fast, distraction-free site in light or dark mode, organized into browsable category sliders (**Essays**, **Op-Eds**, **Field Notes**), an inline subscribe box, an About page, an RSS feed (`/rss.xml`), and a clean 404 page.

|                                   Desktop (Light)                                    |                                   Desktop (Dark)                                   |
| :----------------------------------------------------------------------------------: | :--------------------------------------------------------------------------------: |
| ![Note page in light mode with table of contents](docs/images/reader-note-light.png) | ![Note page in dark mode with table of contents](docs/images/reader-note-dark.png) |

|                                 Category slider                                  |                                Inline subscribe section                                |
| :------------------------------------------------------------------------------: | :------------------------------------------------------------------------------------: |
| ![Category slider for Essays and Op-Eds](docs/images/reader-category-slider.png) | ![Inline email subscribe section on the reader site](docs/images/reader-subscribe.png) |

|                 About page                  |                    404 page                    |
| :-----------------------------------------: | :--------------------------------------------: |
| ![About page](docs/images/reader-about.png) | ![Custom 404 page](docs/images/reader-404.png) |

<details>
<summary><strong>Mobile reader views (390×844)</strong></summary>

|                       Home (Mobile)                       |                      Note Light (Mobile)                       |                      Note Dark (Mobile)                      |
| :-------------------------------------------------------: | :------------------------------------------------------------: | :----------------------------------------------------------: |
| ![Mobile reader home](docs/images/reader-home-mobile.png) | ![Mobile note light](docs/images/reader-note-light-mobile.png) | ![Mobile note dark](docs/images/reader-note-dark-mobile.png) |

</details>

---

## 2. What you need

**Nothing is hosted for you.** Notesby is fully open source: you bring your own database and your own Google Cloud project, and you keep complete ownership of your publication and data.

### To put your site online (Google Cloud)

- **A Google account** with access to [Google Cloud Console](https://console.cloud.google.com).
- **A Google Cloud project with billing enabled.** Typical running cost is **$10–$15 per month** (a small Cloud SQL `db-f1-micro` PostgreSQL database accounts for most of that; Cloud Run scales to zero when idle and Cloud Storage costs pennies per month for images).
- **A custom domain (optional).** You can start on the free `*.run.app` address Google Cloud gives you and attach your own domain later.

### To try or develop on your computer

- **Node.js 22** (or newer LTS)
- **pnpm** (`corepack enable` or `npm install -g pnpm`)
- **Docker** (used to run a local PostgreSQL database and local file-storage emulator)

---

## 3. Path 1: Try it on your computer

Five commands get a full local Notesby site running on port **4330**:

```bash
# 1. Download the repository
git clone https://github.com/CLSTRE-ORG/Notesby.git && cd Notesby

# 2. Install packages and create your local environment file
pnpm install && cp .env.local.example .env.local

# 3. Start local PostgreSQL (port 5432) and media storage (port 4443)
pnpm run services:infra

# 4. Create the database tables and your first local admin account
pnpm run db:init

# 5. Start the local server on http://localhost:4330
pnpm dev
```

Now open:

- **Reader site**: `http://localhost:4330`
- **Admin sign-in**: `http://localhost:4330/admin/login` (uses the `ADMIN_EMAIL` and `ADMIN_PASSWORD` from `.env.local` — passwords must be at least **12 characters**).
- **First-run wizard**: If you skip creating an admin in `.env.local` (on a brand-new empty database), visiting `http://localhost:4330/admin/setup` walks you through setup in the browser.

> **Want to explore with sample essays and subscribers first?** Run `pnpm run demo:setup` to build a separate fictional database (`notesby_demo`) without touching your own local database. See the [Demo Data guide](docs/demo-data.md).

---

## 4. Path 2: Put it online (Google Cloud)

You do not need to install anything on your laptop to put Notesby online. Open [Google Cloud Shell](https://shell.cloud.google.com) in your browser, clone the repository, and run the provisioning script:

```bash
git clone https://github.com/CLSTRE-ORG/Notesby.git
cd Notesby
bash scripts/setup-gcp.sh
```

The script asks for your **GCP Project ID**, **region** (default `us-central1`), **service name** (default `notesby`), and a **PostgreSQL password** (at least 16 characters).

### What the script creates

1. **Enables required GCP APIs** (`run`, `sqladmin`, `storage`, `secretmanager`, `cloudbuild`, `containerregistry`, `iam`).
2. **Cloud SQL PostgreSQL 15 database** (`db-f1-micro`, 10 GB SSD with auto-increase and daily automatic backups at 03:00, keeping 7 backups).
3. **Google Cloud Storage bucket** (`<project>-<service>-media`) configured for public image reads and browser upload CORS.
4. **Secret Manager secrets** (`notesby-database-url`, `notesby-session-secret`, `notesby-gcs-bucket`).
5. **Cloud Run web service** (`512Mi` memory, `1` CPU, port `8080`, scales from `0` to `3` instances) built via Cloud Build with minimal IAM permissions.
6. **Database migration job** that runs once to create all required PostgreSQL tables and then cleans itself up.

### How long it takes

Expect **4 to 8 minutes** end to end: about 2–4 minutes for Google Cloud to provision Cloud SQL, and 2–3 minutes to build and deploy the container. When it finishes, the script prints your live URL and a direct link to `/setup`.

### Connecting your own domain (optional)

Once your service is live, map a custom domain with automatic SSL:

```bash
gcloud beta run domain-mappings create \
  --service="notesby" \
  --domain="example.com" \
  --region="us-central1" \
  --project="YOUR_PROJECT_ID"
```

Add the DNS records Google Cloud displays at your domain registrar, then set your canonical domain under **Settings → SEO & Social** so search engines can index your live domain.

For manual step-by-step cloud provisioning, see the [Deployment Guide](docs/deployment.md).

---

## 5. First-run wizard

The first time you open `/setup` (or `/admin/setup`) on a fresh database, Notesby guides you through five steps. Once completed, the wizard locks permanently so no one else can claim your publication.

### Step 1: Cloud Connection

Notesby automatically checks that your PostgreSQL database is connected and your media storage bucket is reachable. When both cards turn green, click **Continue**.

![Setup Wizard Step 1: Cloud Connection health check](docs/images/setup-step-1-connection.png)

### Step 2: Publication Identity

Enter your publication title, your author name, a short bio (up to 200 characters), and your public domain if you have one ready (you can change any of these later in Settings).

![Setup Wizard Step 2: Publication Identity](docs/images/setup-step-2-identity.png)

### Step 3: Master Admin Account

Create your administrator email and password. Passwords require a **minimum of 12 characters**, and the live strength meter helps you pick a strong passphrase.

![Setup Wizard Step 3: Master Admin Account with password strength meter](docs/images/setup-step-3-account.png)

### Step 4: Branding

Optionally upload a profile photo now, or click **Skip for now** and upload your avatar, site logo, and app icons later from Settings.

![Setup Wizard Step 4: Branding and profile photo upload](docs/images/setup-step-4-branding.png)

### Step 5: Review and Launch

Confirm your publication details and click **Launch My Publication**. Notesby saves your settings, creates your admin account, signs you in, and opens the Studio Dashboard.

![Setup Wizard Step 5: Summary and Launch](docs/images/setup-step-5-launch.png)

---

## 6. Write your first note and publish it

### Sign in and open your dashboard

Visit `/admin/login` (or `/login`) and sign in with your admin email and password.

|             Admin Sign-In (Desktop)              |                  Admin Sign-In (Mobile)                   |
| :----------------------------------------------: | :-------------------------------------------------------: |
| ![Admin login page](docs/images/admin-login.png) | ![Admin login mobile](docs/images/admin-login-mobile.png) |

Your Studio Dashboard lists every draft and published note with one-click **Publish / Unpublish**, **Edit**, and **Delete** controls. Published notes that have newer unsaved-to-live edits display an **Unpublished Edits** badge so your public page stays clean until you are ready to push updates.

|                                     Studio Dashboard (Desktop)                                      |                      Studio Dashboard (Mobile)                       |
| :-------------------------------------------------------------------------------------------------: | :------------------------------------------------------------------: |
| ![Admin dashboard showing notes table and unpublished edits badge](docs/images/admin-dashboard.png) | ![Admin dashboard on mobile](docs/images/admin-dashboard-mobile.png) |

### Write in Notesby Studio

Click **New Note** to open the distraction-free editor:

1. **Title & Subtitle**: Type directly at the top of the canvas.
2. **Cover Image**: Click **Add Cover Image** (or drag and drop an image file) to upload a header photo to your storage bucket.
3. **Formatting**: Use the toolbar (`H2`, `H3`, **B**, _I_, links, inline images, quotes, lists, dividers), type Markdown shortcuts (`##`, `###`, `>` or `-`, each followed by a space), or type `/` on a new line to open the floating slash command menu.
4. **Writing Guide**: Click the book icon in the top bar (or press `?`) anytime to open the searchable formatting reference.
5. **Preview & Publish**: Toggle **Reader View** (`Cmd/Ctrl + P`) for a 1:1 preview of the live page. Drafts auto-save continuously to PostgreSQL (with a local browser backup if your connection drops). When you are ready, pick a category (**Essays**, **Op-Eds**, or **Field Notes**) and click **Publish Note**.

|                     Editor with Slash Command Menu (Desktop)                      |                     Editor with Slash Command Menu (Mobile)                      |
| :-------------------------------------------------------------------------------: | :------------------------------------------------------------------------------: |
| ![Notesby Studio editor with slash menu open](docs/images/admin-editor-slash.png) | ![Mobile editor with slash menu open](docs/images/admin-editor-slash-mobile.png) |

![Searchable Writing and Formatting Guide modal](docs/images/admin-writing-guide.png)

For keyboard shortcuts and formatting tips, see the [Notesby Studio Guide](docs/studio-guide.md).

---

## 7. Settings tour

Open **Settings** from the top navigation bar (`/admin/settings`) to customize every aspect of your publication without touching code. Each category lives on its own focused page, and you can jump between sections using the dropdown menu in the header.

![Publication Settings index hub](docs/images/settings-index.png)

### Identity & Header Branding (`/admin/settings/identity`)

Update your publication title, author name, author bio, profile avatar, and custom site logo (or reset to the default Notesby mark at any time).

![Identity and Header Branding settings](docs/images/settings-identity.png)

### PWA & Web App Icons (`/admin/settings/pwa`)

Upload your browser favicon and mobile home screen Apple Touch Icon. Notesby automatically serves an up-to-date `/manifest.webmanifest`.

![PWA and Web App Icons settings](docs/images/settings-pwa.png)

### Reading & Post Experience (`/admin/settings/reading`)

Customize the post-footer author sign-off and the Markdown copy shown on your `/about` page.

![Reading and Post Experience settings](docs/images/settings-reading.png)

### Legal, Copyright & Policies (`/admin/settings/legal`)

Set your legal entity name, footer copyright notice, and optional custom Markdown for your Privacy Policy (`/privacy`), Terms of Service (`/terms`), and AI & Crawler Policy (`/ai-policy`).

![Legal, Copyright, and Policies settings](docs/images/settings-legal.png)

### SEO & Social Profiles (`/admin/settings/seo`)

Configure your canonical publication domain, site description, contact email, and public X, LinkedIn, and GitHub links. Your domain controls canonical URLs, JSON-LD structured data, RSS links, sitemaps, and search-engine indexability.

![SEO and Social Profiles settings](docs/images/settings-seo.png)

### Analytics, Search Engine Verifications & `robots.txt` (`/admin/settings/analytics`)

Add optional Google Analytics 4 (`G-XXXXXXXXXX`) or Google Tag Manager (`GTM-XXXXXXX`) IDs (injected only on public reader pages, never inside the admin portal), verify ownership with Google Search Console, Bing Webmaster Tools, Pinterest, and Yandex, and edit your live `/robots.txt` rules with one-click presets (**Load Default**, **Block AI Crawlers**, **Reset to Auto**).

|                          Analytics & Search Engine Verifications                          |                        Robots.txt & Crawler Rules                         |
| :---------------------------------------------------------------------------------------: | :-----------------------------------------------------------------------: |
| ![Analytics and Search Engine Verifications settings](docs/images/settings-analytics.png) | ![Robots.txt and Crawler Rules settings](docs/images/settings-robots.png) |

### Email Subscription & Subscribers (`/admin/settings/subscription` & `/admin`)

Toggle the inline subscribe box and exit-intent/scroll popup independently, customize their headlines and confirmation-page copy, and view or export your subscriber list as a CSV directly from the bottom of the Studio Dashboard.

|                      Email Subscription Settings                      |                       Email Subscribers Table & CSV Export                        |
| :-------------------------------------------------------------------: | :-------------------------------------------------------------------------------: |
| ![Email Subscription settings](docs/images/settings-subscription.png) | ![Email Subscribers table in the admin portal](docs/images/admin-subscribers.png) |

---

## 8. Staging versus production (for GitHub deploys)

If you connect your repository to Google Cloud Build for automated deploys, Notesby includes two separate pipeline configs:

| Environment    | Pipeline file             | Secret prefix | Database                                                     | Search engine indexing                                                                       |
| :------------- | :------------------------ | :------------ | :----------------------------------------------------------- | :------------------------------------------------------------------------------------------- |
| **Staging**    | `cloudbuild.staging.yaml` | `STAGING_`    | Any external PostgreSQL database (or separate test database) | Automatically **blocked** (`noindex, nofollow`, `Disallow: /`, `/sitemap.xml` returns `404`) |
| **Production** | `cloudbuild.yaml`         | `PROD_`       | Google Cloud SQL (`db-f1-micro` via Unix socket proxy)       | **Indexed** on your configured production domain only                                        |

Notesby checks the hostname on every request. Preview URLs (`*.run.app`), `localhost`, and any service deployed with `APP_ENV=staging` (or with `staging`, `stage`, `preview`, `dev`, `test`, or `qa` in the service name) are automatically kept out of search results so test drafts never leak into Google.

For full Cloud Build substitution and Secret Manager setup, see the [Multi-Environment Deployment Guide](docs/deployment-guide.md).

---

## 9. Updating, backup & restore, and troubleshooting

### Updating Notesby

Notesby keeps its engine (`src/components/`, `src/layouts/`, `src/styles/`, `src/pages/`) cleanly separated from your database content and `notes.config.ts`. To pull new features and fixes from `CLSTRE-ORG/Notesby` without overwriting your work, follow the [Upstream Sync Guide](docs/upstream-sync.md).

### Backup and restore

- **On your computer (Docker PostgreSQL)**:

  ```bash
  # Backup your local database to a SQL file
  docker exec notesby_db pg_dump -U notesby notesby > notesby-backup.sql

  # Restore from a SQL backup
  docker exec -i notesby_db psql -U notesby -d notesby < notesby-backup.sql
  ```

- **On Google Cloud (Cloud SQL & GCS)**:
  - `scripts/setup-gcp.sh` enables automatic daily Cloud SQL backups at `03:00` with 7 days of retention. View or restore them in Google Cloud Console under **SQL → Backups** (or via `gcloud sql backups list --instance=notesby-db`).
  - Back up uploaded images anytime with `gcloud storage cp -r gs://YOUR_MEDIA_BUCKET ./media-backup/`.
  - Download your subscriber list anytime by clicking **Export CSV** in the Studio Dashboard.

### Troubleshooting

| You see…                                                   | Do this                                                                                                                                                                     |
| :--------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **`Connection refused` to PostgreSQL locally**             | Start the local Docker containers with `pnpm run services:infra` and check status with `pnpm run services:status`.                                                          |
| **`Password must be at least 12 characters`**              | Use a password of 12 or more characters in the setup wizard or `ADMIN_PASSWORD` in `.env.local`.                                                                            |
| **Locked out of `/admin/login` (forgot password)**         | Run `pnpm run rescue:admin` locally (or against your Cloud SQL proxy) to set a new password without needing email/SMTP.                                                     |
| **Setup wizard (`/setup`) redirects to `/admin/login`**    | Setup is already complete and permanently locked. Sign in at `/admin/login` and edit settings under `/admin/settings`.                                                      |
| **Edits to a live note do not appear on the public page**  | Published notes keep draft edits private until you click **Publish changes** in the editor (or **Publish** in the dashboard).                                               |
| **Site shows `noindex` or `Disallow: /` in `/robots.txt`** | Set your real production domain under **Settings → SEO & Social** (and make sure you are visiting your custom domain, not a `*.run.app` preview URL).                       |
| **Stale build cache or weird dev server errors**           | Run `pnpm run fresh` to clear `.astro` cache and restart on port `4330` (your database and media are preserved).                                                            |
| **Image upload fails with size or type error**             | Images must be JPEG, PNG, WebP, AVIF, GIF, or safe SVG and **5 MB or smaller**. Ensure storage (`pnpm run services:infra` locally, or your GCS bucket in GCP) is reachable. |

---

## 10. Costs, security, FAQ, and links

### Costs

A typical personal Notesby site on Google Cloud costs **$10–$15 per month**. The fixed cost is the small Cloud SQL PostgreSQL instance (`db-f1-micro` with 10 GB SSD storage, roughly $7–$10/month); Cloud Run scales to zero when no one is reading and stays inside or near Google Cloud's free tier for typical traffic, Cloud Storage costs pennies per month for images, and Notesby intentionally avoids Redis (saving ~$40+/month).

### Security

Notesby is hardened by default: passwords require at least 12 characters and are hashed with bcrypt, 256-bit session tokens are stored only as SHA-256 hashes inside `HttpOnly` + `SameSite=Lax` cookies, sign-in/setup/signup/upload endpoints are rate-limited in PostgreSQL across instances, every write request checks same-origin CSRF headers, raw HTML in Markdown is sanitized, and uploaded images are content-sniffed and size-capped at 5 MB. See [SECURITY.md](SECURITY.md) for full details and vulnerability reporting.

### Frequently asked questions

**Is Notesby free to use?**
Yes. Notesby is open source under the [MIT License](LICENSE). You only pay your own cloud provider (such as Google Cloud) for the server and database you run.

**Do I need to know how to code to run it?**
You only need to run one setup script in Google Cloud Shell (or five commands locally). After that, writing, image uploads, settings, SEO, `robots.txt`, and subscriber exports all happen inside the browser.

**Can I migrate away later if I want to?**
Yes. Every note is stored as clean Markdown in standard PostgreSQL, images live as regular files in your storage bucket, and subscribers export to plain CSV in one click.

**Does Notesby track my readers?**
No. There are zero tracking scripts, zero ad pixels, and zero cookie banners out of the box. Google Analytics and Google Tag Manager are strictly opt-in under **Settings → Analytics & Search Engines**.

**Can I use a custom domain with HTTPS?**
Yes. Google Cloud Run provisions and renews free automatic SSL certificates for any custom domain you map to your service.

**How do I test changes without breaking my live site?**
Use `pnpm run demo:setup` locally for a separate fictional sandbox, or set up a staging Cloud Run service with `cloudbuild.staging.yaml` (automatically hidden from search engines).

### Further reading

- [README](README.md) — Project overview and CLI quick reference
- [Notesby Studio Guide](docs/studio-guide.md) — Editor formatting, shortcuts, and writing workflow
- [Demo Data Guide](docs/demo-data.md) — Fictional local sandbox for testing and screenshots
- [Operations & CLI Reference](docs/operations.md) — Docker services, cleanup commands, and database tools
- [Sovereign Storage & Media](docs/storage.md) — How cover images and inline uploads work locally and on GCS
- [Deployment Guide](docs/deployment.md) — Google Cloud Run & Cloud SQL setup
- [Multi-Environment Guide](docs/deployment-guide.md) — Staging vs. production pipelines and search-indexing protection
- [Upstream Sync Guide](docs/upstream-sync.md) — Pulling engine updates without losing your content
- [Customization Guide](docs/configuration.md) — Configuring `notes.config.ts` defaults
- [Authoring Guide](docs/authoring-guide.md) — Markdown syntax and editorial categories
- [Security Policy](SECURITY.md) — Built-in protections and reporting vulnerabilities
- [Changelog](CHANGELOG.md) — Release history
