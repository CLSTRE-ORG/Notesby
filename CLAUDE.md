# Notesby — Claude Code Instructions

## Overview

**Notesby** is an open-source, minimalist sovereign publishing engine where every post is a note. Built for distraction-free reading, editorial essays, and sovereign cloud deployment.

Author & Lead Architect: Xavier Lawrence ([notesbyxavier.com](https://notesbyxavier.com))
Brand: CLSTRE Ecosystem ([clstre.com](https://clstre.com))

## Architecture & Tech Stack

- **Framework**: Astro 5 (Hybrid SSR with `@astrojs/node`, Port `4330`).
- **Styling**: Vanilla CSS & SCSS (`$primary-accent: #075aaa`). Zero Tailwind or heavy utility frameworks.
- **Database**: PostgreSQL (Cloud SQL `db-f1-micro` in production; local container in development).
- **ORM**: Drizzle ORM (Type-safe, compiles to raw SQL).
- **Media / Assets**: Google Cloud Storage (GCS) (or local fake-gcs-server emulator).
- **Compute / Host**: Google Cloud Run (Docker container, port 8080 in cloud).
- **Cache / Queue**: NO REDIS. Strictly avoided for cost and architectural simplicity.

## Editorial Primitives

1. **Field Notes**: Short-form dispatches, raw observations, micro-essays (100–300 words).
2. **Editorial Essays**: Long-form, deep-dive research with rich typography, table of contents, reading time.
3. **Op-Eds**: Focused cultural commentary and critique.

## Common Commands

- **Environment Hydration**: `pnpm run hydrate` (or `pnpm run setup:env`) — synchronizes `.env` from `.env.local`
- **Database Initialization**: `pnpm run db:init` (hydrates `.env`, runs idempotent Drizzle migrations, and bootstraps local admin from `.env.local`)
- **Development Server**: `pnpm dev` (starts Astro on port `4330`)
- **Docker Services**: `pnpm run services:infra` (starts PostgreSQL & GCS emulator)
- **Claude Code CLI**: `pnpm run claude` (launches Claude Code using OpenRouter)
- **Gemini CLI**: `pnpm run gemini` (launches Gemini CLI using Google AI Studio)
- **Validation Pipeline**: `pnpm validate` (runs full 8-phase integrity test suite)
- **Format Code**: `pnpm format` (runs Prettier)
- **Typecheck**: `pnpm typecheck` (`astro check && tsc --noEmit`)
- **Build**: `pnpm build`

## Key Engineering Rules

1. **Preserve Upstream Boundaries**: Bespoke user code must remain modular for syncing from `CLSTRE-ORG/Notesby`.
2. **Lean Dependencies**: Do not introduce heavy npm packages or client-side libraries unless essential.
3. **Strict Path Aliases**: Always use `@/` for `src/` and `@config` for `notes.config.ts`. Zero relative (`../`) imports in `src/`.
4. **Validation Prerequisite**: Always run `pnpm validate` before committing any changes.
5. **Never trust Astro's request host**: behind Cloud Run `Astro.url` reports `localhost`. Read the `Host` / `X-Forwarded-Host` headers (see `src/lib/indexing.ts`, `src/middleware.ts`). `security.checkOrigin` stays `false`; CSRF is enforced in middleware.
6. **No site-specific values in the engine**: no personal domains, emails or names beyond author/CLSTRE attribution. Placeholders stay generic (`example.com`, `Jane Doe`).
7. **Changelog**: every user-visible change goes under `## [Unreleased]` in `CHANGELOG.md` (checked by `pnpm validate`).

For full architectural specifications, see `AGENTS.md`.
