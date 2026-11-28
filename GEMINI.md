# Notesby — Gemini CLI Context & Instructions

## Project Overview

**Notesby** is an open-source sovereign publishing engine optimized for Google Cloud Platform (Cloud Run, Cloud SQL `db-f1-micro`, GCS).

- Author: Xavier Lawrence ([notesbyxavier.com](https://notesbyxavier.com))
- Ecosystem: CLSTRE ([clstre.com](https://clstre.com))

## Core Stack

- **Astro 5**: Hybrid SSR with `@astrojs/node` on port `4330`.
- **Drizzle ORM & PostgreSQL**: Fast relational database, zero runtime overhead.
- **SCSS / Vanilla CSS**: Design tokens with brand blue `#075aaa`. No Tailwind.
- **Google Cloud Platform**: Turnkey Cloud Run + Cloud SQL + GCS. Zero Redis.

## Editorial Taxonomy

- **Field Notes**: Micro-essays, dispatches (100–300 words).
- **Editorial Essays**: Long-form research monographs with TOC and reading times.
- **Op-Eds**: Commentary and perspectives.

## Essential Commands

- `pnpm run hydrate`: Synchronize `.env` from `.env.local`
- `pnpm run db:init`: Hydrate `.env`, run Drizzle migrations, and bootstrap admin login
- `pnpm dev`: Start local development server on port 4330
- `pnpm run claude`: Launch Claude Code CLI
- `pnpm run gemini`: Launch Gemini CLI
- `pnpm validate`: Run 8-phase platform integrity suite
- `pnpm format`: Format all files with Prettier

## Rules for Agents

1. Keep dependencies lean and minimal.
2. Follow strict path aliases (`@/` and `@config`). Never use relative imports with `../` inside `src/`.
3. Preserve upstream modularity.
4. Run `pnpm validate` before finalizing work.

See `AGENTS.md` and `CLAUDE.md` for additional details.
