# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Next.js 16 **multi-brand platform** hosting two French comic-book event sites from a single codebase:

- **La Bande des Idées** (BDI) — long-running association, production Vercel deployment
- **C'est Marseille BD** (CMBD) — brand-new event, not yet deployed

The active brand is selected at build time via the `BRAND` env var (mirrored in `NEXT_PUBLIC_BRAND` for client-side code). Each brand is a separate Vercel deployment with its own Postgres, its own Google OAuth client, its own domain, but the same shared codebase.

**Stack:** Next.js 16 (App Router), React 19, Prisma 7 + PostgreSQL, NextAuth v5 beta (Google OAuth), next-intl, TailwindCSS 4, Zod, Vitest.

## Brand architecture

The brand module lives at `config/brand/`:

- **`types.ts`** — `Brand`, `ThemeColors`, `HighlightFeature` shapes.
- **`bdi.ts`** — BDI brand config: names, palette, contact info, social URLs, iCal PRODID, assets paths, `features.defaultHighlight` populated.
- **`cmbd.ts`** — CMBD brand config: same shape, Mediterranean palette, CMBD contact info, no default highlight.
- **`registry.ts`** — `Record<BrandId, Brand>` mapping.
- **`index.ts`** — reads `NEXT_PUBLIC_BRAND` (or falls back to `BRAND`), validates, exports the resolved `brand` object.

Everything else imports `brand` as:

```ts
import { brand } from '@/config/brand';
```

Because `NEXT_PUBLIC_BRAND` is inlined into the client bundle at build time, `brand` works in both server and client components — the resolved object is bundled directly, no runtime `process.env` lookup in the browser.

### Adding a new brand

1. Create `config/brand/<id>.ts` exporting a `Brand` object.
2. Add it to the `brands` record in `config/brand/registry.ts` and update `BrandId` in `config/brand/types.ts`.
3. Add the brand CSS palette block to `app/ui/global.css` under a new `.brand-<id>` selector, plus four `.brand-<id> .card-cycle > *:nth-child(4n+N)` rules for the list page rotation.
4. Add placeholder assets under `public/brands/<id>/` (`logo`, `hero`, `icon.png`, `apple-icon.png`, `favicon.png`) and reference them in the brand's `assets` field.
5. Set `BRAND=<id>` + `NEXT_PUBLIC_BRAND=<id>` in the deployment's env vars.
6. Point the deployment at a fresh Postgres and set `POSTGRES_URL` + `POSTGRES_URL_NON_POOLING` — the `vercel-build` script applies migrations on the first production deploy.

No other file changes needed — every brand-driven string, colour, asset, and feature flag comes from the brand module.

## Commands

```bash
npm run dev:bdi        # Start dev server with BRAND=bdi
npm run dev:cmbd       # Start dev server with BRAND=cmbd
npm run build:bdi      # Production build for BDI
npm run build:cmbd     # Production build for CMBD
npm run lint           # ESLint 10 flat config
npm run test           # Vitest
npm run test:watch     # Vitest watch mode
npm run seed:bdi       # Seed BDI data (refuses unless BRAND=bdi)
```

`postinstall` runs `prisma generate` automatically.

Webpack mode is required — next-intl's plugin does not support Turbopack. All `dev` / `build` scripts already pass `--webpack`.

### Tests (unit + integration)

The project runs on **Node 24** (`.nvmrc`, `engines`, CI and Vercel). A non-login shell may still default to an older Node, so run `nvm use` first.

If `node_modules` looks gutted (e.g. `picomatch` missing its `index.js`), run `npm ci` under that Node to restore it.

- **Unit tests** need no server: `npm run test` (or target files with `npx vitest run <path>`).
- **Integration tests** (`__tests__/integration/routes.test.ts`) hit a live dev server over HTTP. They default to `http://localhost:3000` and honor the `TEST_BASE_URL` env var (no file edit needed to retarget a port). The DB-backed list pages only need the schema applied — an empty DB still returns 200 — not seed data.

> ⚠️ **`.env` / `.env.local` point at the remote production Postgres (Vercel).**
> Never run `prisma migrate deploy` or `seed:bdi` with those loaded — `seed:bdi`
> clears every table first. Local/test work must point `POSTGRES_URL` at the
> docker compose DB. The `db:*` and `dev:local` scripts below hard-code
> `localhost`, so use them rather than the raw commands.

Reusable local DB (docker compose Postgres — `admin/admin`, db `bd_platform`, persistent volume), then run the app + integration suite against it:

```bash
npm run db:up           # start Postgres, wait until healthy
npm run db:setup        # up + migrate + seed BDI placeholder data (all vs localhost)
npm run db:reset        # wipe the volume and recreate a fresh DB
npm run db:down         # stop

npm run dev:local       # next dev on :3000 with POSTGRES_URL forced to localhost
npm run test:integration   # vitest integration suite (honors TEST_BASE_URL, default :3000)
```

`scripts/test-db.sh [--seed]` is the underlying helper — it always targets `localhost`, never the remote DB.

## Docker images (VPS)

The sites still run on Vercel. The same code also builds the images for a VPS (Caddy, Postgres 18, one container per site), so **every change must work on both**.

`Dockerfile` has two targets, built once per brand (`BRAND` and `NEXT_PUBLIC_BRAND` build arguments, which must match): `runner` is the site on port 3000, `migrate` runs `prisma migrate deploy` and exits. Neither needs a database or a secret to build. Test them as the server runs them, against a throwaway Postgres:

```bash
docker build --build-arg BRAND=bdi --target runner -t bdi:local .
docker build --build-arg BRAND=bdi --target migrate -t bdi-migrate:local .
scripts/smoke-image.sh bdi local
```

CI does this for both brands on every PR. On `main` the `deploy` job then sends the tested images over SSH, but only when the repository variable `VPS_DEPLOY` is `true`.

Off Vercel:
- `AUTH_URL` is required, set to the public address. Without it Auth.js sends Google a `https://0.0.0.0:3000` callback and sign-in fails.
- `COVERS_DIR` is the folder for event covers, instead of Vercel Blob. Caddy serves it at `/media/covers/`. File names contain a hash of the content, because browsers keep them for a year.
- `VERCEL_DEPLOYMENT_ID` is set to the commit SHA in the image, for the keys in `cached-read.ts`.
- Cached pages and data stay in memory (`isrFlushToDisk: false` in `next.config.js`): Next.js keeps track of expired tags in memory only, so files would bring old pages back after a restart.
- `GET /api/health` never queries the database: on Vercel an uptime check would keep Neon awake.

## Dependencies and security

- `renovate.json`: patch and minor updates merge by themselves after 7 days with green CI; majors, 0.x minors and the framework, database and auth packages wait for a person. Version caps are explained in that file.
- `.github/workflows/security.yml`: Trivy and `npm audit`, weekly and on every PR. It fails on a HIGH/CRITICAL finding that has a fix, and opens an issue when `main` is affected.
- Install with plain `npm ci`; `--legacy-peer-deps` is no longer needed.

## Database

Prisma schema at `prisma/schema.prisma`. The app connects with `POSTGRES_URL` (`app/lib/prisma.ts`), migrations with the direct `POSTGRES_URL_NON_POOLING` (`prisma.config.ts`), and scripts through `scripts/db.js`. Each brand deployment targets its own Postgres instance; the schema is identical.

**Migrations on deploy:** the `vercel-build` script runs `prisma migrate deploy` **only on production deploys** (gated on `VERCEL_ENV=production`) and then `next build`. So each production deployment migrates *its own* database (one Neon project each: BDI → `bdi-prod`, CMBD → `cmbd`) from that project's env vars — no manual step, no secrets in git. Preview deploys skip migrate (CMBD previews share the prod DB; BDI previews still point at the old, over-quota project until its data is imported into `bdi-prod`), and CI (`npm run build`) never runs migrate.

**Pausing admin edits:** `ADMIN_EDITING_PAUSED=true` blocks every admin Server Action and the CSV import (`auth-utils.ts`) and shows a notice in `/admin`. It is read at runtime but needs a redeploy to change on Vercel.

**Core models:** `Event`, `Bd`, `Author`, `Publisher`, `Genre`, `InstagramPost`, `WizardDraft`. Site content: `Highlight`, `ContactSection`, `LegalPage`. Junction tables: `BdAuthor`, `AuthorEvent`, `BdEvent`, `BdGenre`. Prisma client singleton in `app/lib/prisma.ts`.

Local Postgres via `docker compose up -d` (see `docker-compose.yml`) — exposes a single `bd_platform` database (`admin/admin`). Because `.env`/`.env.local` point at the remote production DB, target the local one by overriding `POSTGRES_URL` — the `npm run db:*` / `dev:local` helpers do this (see **Tests** above).

### Per-brand seed scripts

`scripts/seed-bdi.js` seeds ~92 past BDI events, ~110 authors, ~400 comics from `app/lib/placeholder-bdi-data.js`. It refuses to run if `BRAND != 'bdi'` so it can't accidentally pollute a CMBD database.

CMBD has no seed script — the DB starts empty. Populate via the admin UI or the `/admin/import-export` CSV route.

## Architecture

### Route structure (`app/[locale]/`)

All routes are i18n-aware under `[locale]` (fr/en, default: fr).

**Public pages** — `(dashboard)/` layout group with `SideNav`:
- `(overview)` — hero banner (brand-driven), next event card, admin-managed highlights section (absent with no active `Highlight` row, a static banner with one, a carousel with several), Instagram embeds.
- `events/`, `events/[id]`
- `bds/`, `bds/[id]`
- `authors/`, `authors/[id]`
- `publishers/`, `publishers/[id]`
- `contact` — brand-driven email, Facebook, Instagram cards.
- `mentions-legales` — the legal notice French law requires. Publisher: `longName`, `legalForm` and `email` in `config/brand/<id>.ts`; nobody is named, which the law allows only while the host has the publishers' name, address and telephone number. Host: `config/hosting.ts`, the only file to change when the sites move. `/legal` and `/legal-notice` lead there.
- `[legalSlug]` — the charter: how people should behave at the events. Title, address and text are edited in `/admin/legal`. It is not legal content: `LegalPage` and `legal` are only its first name in the code.

**Admin pages** — `/admin/` (protected, Google OAuth + email whitelist):
- CRUD for events, BDs, authors, publishers, genres
- `admin/import-export` — CSV import/export
- `admin/home` — the editable home page sections as tabs: Highlights (`?section=highlights`, with `admin/home/highlights/create` and `.../[id]/edit`) and Instagram posts (`?section=instagram`)
- `admin/contact`, `admin/legal` — contact cards and the charter
- `admin/events/create` — multi-step new-event wizard

**Pages kept by the CDN** — the home, contact, event and legal notice pages are built on their first visit (`generateStaticParams` returns nothing, as builds have no database), then served as they are to everyone until an admin edit expires them. So nothing in them, `SideNav` or the layouts above may depend on the visitor: no `auth()`, `cookies()` or `headers()`. `proxy.ts` skips every public page; only `/`, sign-in and admin addresses go through it.

**API routes** — `app/api/`: NextAuth handlers, event ICS, admin CSV export/import, `health`.

**Site map** — `app/sitemap.ts`, on the host in `brand.domain`. Add any new public page to its list.

### Key lib files (`app/lib/`)

- **`data.ts`** — Prisma read queries (`fetchCardData`, `fetchFiltered*`, `fetchPaginated*`)
- **`public-data.ts`** — the reads behind the public pages, searches included, answered from one cached copy of all the content (`cached-read.ts`, one shared tag, 7 days), so that refilling the cache wakes Neon once. The copy is shared between requests: never modify what these functions return. Public pages import from here, admin pages from `data.ts`. Every write must expire the tag: `expirePublicContent()` in `actions.ts`, `revalidateTag` in the CSV import. Edits made in SQL or from a preview deployment reach production after a deploy, an admin save there, or 7 days
- **`actions.ts`** — Server Actions, Zod-validated
- **`definitions.ts`** — TypeScript types
- **`ics.ts`** — iCalendar generator; PRODID + UID suffix come from `brand.icsPRODID` and `brand.icsUidSuffix`
- **`highlights.ts`** — home page highlights: URL/image validation, locale resolution, brand default
- **`csv.ts`** — CSV parse/emit helpers
- **`prisma.ts`** — Prisma client singleton

### UI components (`app/ui/`)

Organized by domain: `events/`, `bds/`, `authors/`, `home/`, `admin/`, `publishers/`, `genres/`, `wizard/`, `shadcn/`. Shared components at the root of `app/ui/`.

### Auth

NextAuth v5 beta with **Google OAuth** provider. Admin access restricted to whitelisted emails (`ADMIN_EMAILS` env var, read in `auth.config.ts`). `proxy.ts` runs the `authorized()` callback on sign-in and admin addresses, and the admin layout checks the session again.

### i18n

**next-intl** with `[locale]` routing. Supported locales: `fr` (default), `en`. Translation files in `messages/{fr,en}.json`. The `__tests__/i18n/messages.test.ts` test enforces key parity between locales.

Brand-specific strings (long name, short name, Instagram handle, email, Facebook URL) are **not** in the i18n files — they come from the brand module. The one templated exception is `contact.facebookPage`, which interpolates `brand.longName` via the ICU `{brand}` placeholder.

## Theming

`app/ui/global.css` ships both brand palettes under `.brand-bdi` and `.brand-cmbd` class selectors. The root layout (`app/layout.tsx`) applies `className={brand-${brand.id}}` to `<html>`. The `@theme inline` block hoists the CSS variables into Tailwind utilities (`bg-primary`, `text-accent`, etc.) without change.

The four `.card-cycle > *:nth-child(4n+N)` rules for list-page card rotations are also scoped per brand (`.brand-bdi .card-cycle > …`, `.brand-cmbd .card-cycle > …`).

Fonts are brand-neutral: Inter (body), Lusitana (headings), Bangers (hero) via `next/font/google`.

## Conventions

- UI text uses i18n keys (French primary, English secondary)
- Brand-specific values come from `@/config/brand`, not i18n
- `@/*` path alias mapped to project root
- Server Components for data fetching; Client Components (`'use client'`) for interactivity
- ESLint 10 flat config (`eslint.config.mjs`), extends `next/core-web-vitals`
- Webpack mode required (next-intl plugin does not support Turbopack)
- Docker Compose available for local PostgreSQL (`docker-compose.yml`)

## Security

- Google OAuth with email whitelist for admin access
- HSTS, X-Frame-Options: DENY, Permissions-Policy disables camera/mic/geolocation, strict Referrer-Policy (configured in `next.config.js` headers)
- Zod validation on all Server Action form inputs
- Prisma parameterized queries (no raw SQL)
- No secrets in client code; env vars via `.env` (see `.env.example`)
