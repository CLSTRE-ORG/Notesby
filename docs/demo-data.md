# Demo Data

Notesby ships with a one-command **demo database**: a fictional publication ("The Quiet Desk" by Jane Doe)
with sample essays, op-eds, field notes, a draft, and subscribers. It is ideal for:

- trying the portal without writing anything,
- capturing documentation screenshots,
- testing UI changes against realistic content.

Everything in it is fictional. Emails use `example.com`, and no real names or domains appear.

## Quick start

Requires the local services (`pnpm run services:infra`).

```bash
# 1. Build (or reset) the demo database. Safe to re-run at any time.
pnpm run demo:setup

# 2. Start the site against the demo database on a different port,
#    so your real development server and data stay untouched.
DATABASE_URL="postgresql://notesby:notesby@127.0.0.1:5432/notesby_demo" npx astro dev --port 4331
```

Open <http://localhost:4331>, then sign in at `/admin/login`:

| Field    | Value               |
| :------- | :------------------ |
| Email    | `demo@example.com`  |
| Password | `demo-password-123` |

## What is included

| Item        | Details                                                                                  |
| :---------- | :--------------------------------------------------------------------------------------- |
| Notes       | 10 total: 4 Essays + 2 Op-Eds + 3 Field Notes published, plus 1 unfinished draft         |
| Edge states | 1 published note with **unpublished changes** (shows the badge in the portal and editor) |
| Subscribers | 14 fictional signups from the inline section and the popup, spread over six weeks        |
| Settings    | Publication identity, domain `https://example.com`, subscriptions enabled                |

Content lives in `scripts/demo-content.ts`; edit it to change what the demo shows.

## Safety

- The command only creates or wipes a database whose name **ends in `_demo`** (default `notesby_demo`).
- It refuses non-local database hosts unless you pass `--allow-remote`.
- It never touches the database in `DATABASE_URL` other than to connect to the server.

## Taking documentation screenshots

- Use the demo database, never real data (the subscribers table shows email addresses).
- Because the demo domain is `example.com`, pages are served with `noindex`; that is expected.
- Suggested viewport: 1440×900 desktop and 390×844 mobile, in both light and dark mode.
