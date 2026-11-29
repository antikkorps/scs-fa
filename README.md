# scsFirearm — Firearms e-commerce

Nuxt 4 + Fastify + Drizzle + Postgres monorepo for a firearms e-commerce platform (weapons, ammunition, accessories, Gun Art).

## Stack

- **Frontend**: Nuxt 4, Vue 3 — hand-written components on the design tokens of `apps/web/app/assets/css/tokens.css` (no UI kit)
- **Backend**: Fastify 5 (ESM), Drizzle ORM 0.45, PostgreSQL 18
- **Shared**: Zod (validation), shared types & constants
- **Tooling**: pnpm workspaces, Biome (lint + format), Vitest, strict TypeScript
- **Security**: `@fastify/helmet`, `@fastify/rate-limit`, JWT access + opaque rotating refresh tokens, argon2id password hashing (OWASP 2024 parameters)

## Requirements

- Node ≥ 22 (LTS)
- pnpm ≥ 10
- Docker (for the dev Postgres)

## Quick start

```bash
# 1. Install dependencies
pnpm install

# 2. Configure the API env (set random JWT secrets)
cp apps/api/.env.example apps/api/.env
# edit apps/api/.env if needed (ports, S3, SMTP)

# 3. Start Postgres (5435) + Mailpit, the local SMTP trap (8025)
pnpm docker:up

# 4. Apply the schema + seeds (reference data + the demo catalogue)
pnpm db:migrate
pnpm db:seed:demo

# 5. Start the API (port 8081)
pnpm dev:api
# sanity check: curl http://localhost:8081/health

# 6. (other terminal) Start the Nuxt front (port 3000)
pnpm dev:web
```

## Useful scripts

| Command               | Purpose                                                    |
| --------------------- | ---------------------------------------------------------- |
| `pnpm dev:api`        | Fastify API in watch mode                                  |
| `pnpm dev:web`        | Nuxt dev server                                            |
| `pnpm test`           | Vitest across all packages                                 |
| `pnpm test:layout`    | Playwright layout checks on every public page (builds the site first) |
| `pnpm lint`           | Biome lint                                                 |
| `pnpm format`         | Biome format (auto-fix)                                    |
| `pnpm check`          | Biome lint + format combined                               |
| `pnpm verify`         | `biome ci` + typecheck + tests (must pass before commit)   |
| `pnpm db:generate`    | Generate a SQL migration from `schema.ts` (commit the file) |
| `pnpm db:migrate`     | Apply pending migrations (dev, CI and prod)                |
| `pnpm db:push`        | Diff the schema straight into a DB — **prototyping only**, never on a shared or deployed database |
| `pnpm db:seed`        | Reference data + admin (what production runs)              |
| `pnpm db:seed:demo`   | Reference data + the demo catalogue (dev and demos only)   |
| `pnpm db:studio`      | Drizzle Studio web UI                                      |
| `pnpm docker:up/down` | Dev Postgres lifecycle                                     |

## CI

`.forgejo/workflows/ci.yml` runs Biome, typecheck and the full test suite on every
pull request and on pushes to `main` (Forgejo Actions — requires a registered
`forgejo-runner` with the Docker backend). It spins up a Postgres service and runs
the tests against it with `TEST_DB_SKIP_PROVISION=true`, which tells the vitest
global setup to skip the docker drop/create and migrate + seed the existing
service database.

Locally, tests auto-provision a throwaway `armurier_test` database — see
`apps/api/src/test/global-setup.ts` — so they never touch dev data. Both paths
build the schema by **applying the migrations**, so CI, dev and prod are created
the same way and cannot drift. Run the same gate locally with `pnpm verify`.

### Layout checks (Playwright)

A second job, `layout`, runs after `verify` in the official Playwright image.
It loads every public page at 375, 768 and 1280 px against the production build
of the site and fails on: a horizontal overflow, visible text under 12 px, a
missing `header`/`main`/`footer` or anything but one `h1`, a console error or
exception, or a broken image. Rules, not screenshot comparisons. The list of
pages is `apps/web/e2e/pages.spec.ts`; the rules are `apps/web/e2e/layout-rules.ts`.

Playwright starts two servers itself (`apps/web/playwright.config.ts`): the e2e
API (`apps/api/src/e2e/server.ts`), which seeds the reference data, the demo
catalogue and the e2e fixtures (fixed slugs, long names, real visuals through
the upload pipeline) and serves them **in the same process**, since images live
in memory; and the built site. Both use dedicated ports (8091, 3091). Locally
they run against the throwaway `armurier_test` database (run `pnpm test` once
to create it, or set `E2E_DATABASE_URL`), after `pnpm --filter @armurier/web
exec playwright install chromium`.

### Test isolation: checking the suite does not depend on file order

The API tests share one Postgres and run one file at a time
(`fileParallelism: false`), so a suite that leaks or borrows global state can
make an untouched suite go red simply because a new test file changed the
ordering. To check that no such coupling has crept back in, shuffle **the file
order only** and run three passes:

```bash
cd apps/api
pnpm exec vitest run --sequence.shuffle.files=true --sequence.shuffle.tests=false
```

All three must be green. Two rules keep them that way: a suite needing an admin
**creates its own** (with its own e-mail prefix) and deletes it in `afterAll`
rather than borrowing the seeded one, and assertions target the rows the suite
created rather than a global count.

Do **not** measure with plain `--sequence.shuffle`: it also shuffles the tests
*inside* a file, which breaks every integration suite written as a narrative
(create → update → delete) and reports dozens of meaningless failures.

## Database schema

`apps/api/src/db/schema.ts` is what you edit; `apps/api/drizzle/` holds the
generated SQL and is the deployment source of truth. The flow:

```bash
# 1. edit schema.ts, then generate the migration
pnpm db:generate        # writes apps/api/drizzle/NNNN_*.sql

# 2. review the SQL, commit it with the schema change

# 3. apply it
pnpm db:migrate         # dev; CI and prod run the same command
```

Never hand-write ALTERs against a database: a migration that isn't in `drizzle/`
doesn't exist as far as CI and prod are concerned. `db:push` stays available for
throwaway prototyping only.

### Moving a local database from Postgres 17 to 18

Postgres 18 refuses a volume holding 17 data, and its images keep their data one
level deeper (`/var/lib/postgresql/18/docker`, hence the mount on the parent).
A dev volume created before the switch has to be dumped and reloaded once:

```bash
# with the old compose file (postgres:17) still running
docker exec armurier_postgres_dev pg_dumpall -U armurier --clean --if-exists > pg17-dev.sql
docker compose -f docker-compose.dev.yml down
docker volume rm scsfirearm_postgres_data   # the 17 data — the dump above is the copy
docker compose -f docker-compose.dev.yml up -d
docker exec -i armurier_postgres_dev psql -U armurier -d postgres < pg17-dev.sql
```

The restore prints two errors about the `armurier` role (it cannot drop itself,
and the image already created it): both harmless.

## Structure

```
.
├── apps/
│   ├── api/                  # Fastify + Drizzle (port 8081)
│   │   ├── src/
│   │   │   ├── auth/              # register / login / refresh / logout
│   │   │   ├── db/
│   │   │   │   ├── schema.ts      # ⚠ schema source of truth
│   │   │   │   ├── client.ts
│   │   │   │   ├── seeds.ts
│   │   │   │   └── seed-cli.ts
│   │   │   ├── env.ts             # Zod-validated env
│   │   │   ├── types.ts
│   │   │   ├── app.ts             # buildApp() factory (used by tests)
│   │   │   └── index.ts           # Fastify entry
│   │   └── drizzle.config.ts
│   └── web/                  # Nuxt 4 (port 3000)
│       ├── app/app.vue
│       └── nuxt.config.ts
├── packages/
│   └── shared/               # Shared types, constants, Zod schemas
│       └── src/{constants,types,validation}.ts
├── tools/
│   └── catalog-collect/      # Supplier catalogue collection (story 12.2), local only
├── docs/
│   ├── ADR/                  # Architecture Decision Records
│   └── ...
├── BACKLOG.md                # ⭐ single source of truth for the roadmap
├── biome.json
├── renovate.json             # 90-day quarantine, grouped updates
├── docker-compose.dev.yml
└── pnpm-workspace.yaml
```

## Auth endpoints (current)

| Method | Path                  | Notes                                                            |
| ------ | --------------------- | ---------------------------------------------------------------- |
| POST   | `/api/auth/register`  | argon2id, RGPD consent recorded, email lowercase normalization   |
| POST   | `/api/auth/login`     | Lockout after 5 failed attempts (15 min auto-unlock), timing-safe |
| POST   | `/api/auth/refresh`   | Rotates the refresh token (single-use), multi-device sessions    |
| POST   | `/api/auth/logout`    | Revokes the supplied refresh token                               |

Access tokens are JWTs (1 h TTL). Refresh tokens are opaque 32-byte values stored as SHA-256 hashes in the `refresh_tokens` table.

## Newsletter (story 11.4)

Segmented opt-in across the three universes (`armurerie`, `collection`, `gun_art`).
One contact carries N subscriptions, each with its own timestamped consent.

| Method | Path                             | Notes                                                          |
| ------ | -------------------------------- | -------------------------------------------------------------- |
| POST   | `/api/newsletter/subscribe`      | Capture only — nothing is mailed and no contact reaches the provider until confirmed |
| POST   | `/api/newsletter/confirm`        | Double opt-in step 2; single-use link, 72 h TTL                 |
| GET    | `/api/newsletter/subscription`   | Segments behind an unsubscribe link (the address is never echoed back) |
| POST   | `/api/newsletter/unsubscribe`    | Per segment, or all; the last one purges the address            |

- **Double opt-in is ours, not the provider's**: consent (when, from which page, which IP/user-agent) is recorded and timestamped in our own database, so it stays provable if the sending provider ever changes.
- **`NewsletterService`** (`apps/api/src/newsletter/`) is the provider-agnostic seam, mirroring `StorageService`. `mailjet` speaks the REST API over plain `fetch`; `memory` is the in-process driver used by tests, CI and local dev. Set `NEWSLETTER_DRIVER`, the `NEWSLETTER_LIST_ID_*` ids and the `MAILJET_*` keys — nothing Mailjet-specific exists outside that folder.
- **Delivery reports** (`apps/api/src/email-delivery/`) follow the same rule: each e-mail carries our own tracking id, the provider's adapter (chosen by `EMAIL_PROVIDER`) adds the header that makes the provider echo it and turns its webhook payloads into neutral outcomes (`POST /api/webhooks/email`). Changing provider = one adapter + the `.env`.
- **GDPR**: a full unsubscribe **erases the address**; the row survives anonymised (email hash + consent/withdrawal timestamps) so a past consent stays provable without keeping personal data. Consent, confirmation and withdrawal are also written to `audit_logs`.
- Our database is the source of truth: a provider outage never blocks a confirmation, it only leaves `provider_synced_at` null.

## Gun Art image protection (story 11.5)

⚠️ **Deterrence, not a guarantee — say so to the client.** Anything a browser displays is in its cache, and a screenshot defeats every client-side trick. Only the first measure below survives one.

| Measure | Where | What it actually buys |
| ------- | ----- | --------------------- |
| Burnt-in watermark | `apps/api/src/artworks/watermark.ts` (sharp + SVG text) | Survives a screenshot and a re-encode — the only real protection for a limited edition |
| Capped public resolution | `ARTWORK_PUBLIC_MAX_WIDTH` (1400 px) | The print-grade file never leaves the private bucket; a stolen visual is unprintable at size |
| Right-click / drag blocking | `ProtectedImage.vue` (Gun Art views only) | Raises the effort of a casual save. Nothing more |

- **Upload**: `POST /api/admin/artworks/:slug/image` (admin) stores the untouched original at `gun-art/originals/<uuid>` (**private**) and publishes only a capped, watermarked derivative at `gun-art/public/<uuid>.webp`. Both keys share one id, so nothing extra is stored on the artwork; replacing a visual deletes the previous pair.
- **Original**: `GET /api/admin/artworks/:slug/image/original` — admin only, `no-store`, sent as an attachment. That is the file order processing prints, and the only route those bytes travel.
- **Aesthetics are configuration**, because the call belongs to the artist: `ARTWORK_WATERMARK_TEXT`, `_POSITION` (`bottom-right` discreet · `center` · `tiled` assumed and crop-proof), `_OPACITY`, `_SCALE`.
- ⚠️ The mark is **SVG text**, so the runtime needs a font: the API image installs `fonts-dejavu-core`. A font-less runtime would publish visuals with an **empty** watermark — a test asserts ink is actually laid down.
- Deliberately **not** applied to armurerie product photos: no reproduction stake there.

## Gun Art editorial: series, themes and artist (story 11.6)

The collection is read **by series**, not only piece by piece. Three notions became tables rather than columns:

| Table | Why a table |
| ----- | ----------- |
| `artists` | The name, bio and portrait used to be duplicated on **every** artwork — an artist page had no source of truth to read. One row now, with the book link |
| `artwork_themes` | A theme carries its own indexable page, so its label must be unique and stable instead of retyped per series |
| `artwork_series` | The editorial unit: title, presentation text, film or universe of reference, display order |

- **Public routes**: `/collection/serie/:slug`, `/collection/theme/:slug`, `/collection/artiste/:slug`. `/collection/artiste` redirects to the sole artist while there is only one, and is `noindex`.
- **API**: `GET /api/artworks/series`, `/series/:slug`, `/themes`, `/themes/:slug`, and `GET /api/artists`, `/api/artists/:slug`.
- ⚠️ **Reserved artwork slugs** — a static segment wins over `/api/artworks/:slug`, so an artwork carrying one of these becomes unreachable: **`images`** (story 11.5), **`series`**, **`themes`**.
- ⚠️ **The artist name left `search_vector`.** A generated column can only read its own row, so moving the artist out of `artworks` took the name out of the index. `search/global.ts` matches it through the join instead — a test locks that down, because the failure mode is a silent empty result.
- ⚠️ **Migration 0005 drops and re-creates the generated column**, which silently takes its GIN index with it; the Drizzle snapshot still believes the index exists, so the migration re-creates `idx_artworks_search` by hand. Migration 0004 backfills `artists` from the old columns before 0005 removes them.
- **The affiliate book link** is stored on the artist (editable from the backoffice, not by redeploy) and rendered `target="_blank" rel="sponsored noopener"`.
- **SEO**: `Person` on the artist page, `CreativeWorkSeries` on a series, `isPartOf` on an artwork; series, themes and artists are in `sitemap.xml` and `llms-full.txt`.

## Catalogue backoffice (story 7.5a)

Every entity the storefront shows is now created and edited from `/admin` — nothing requires SQL.

| Screen | API |
| ------ | --- |
| `/admin/produits` | `/api/admin/products` (variants, tags, legal category) |
| `/admin/armes-anciennes` | `/api/admin/ancient-weapons` (delivered in 11.2) |
| `/admin/gun-art/oeuvres` | `/api/admin/artworks` (artwork + backing product + numbered edition) |
| `/admin/gun-art/{series,themes,artistes}` | `/api/admin/gun-art/{series,themes,artists}` |
| `/admin/tags` | `/api/admin/tags` |

- **The 11.7 price guard rail applies here**: an artwork is refused when a smaller format would out-price a bigger one, on create *and* on patch — and it validates the grid **after** the patch, since changing the increment alone can break a grid whose factors were untouched. The refusal carries both remedies with numbers. The same shared function also runs live in the form.
- **What is promised stays promised**: a sold or reserved print keeps its price; only prints still on the shelf follow a price change. Deleting an edition with a claimed print is refused — unpublish it instead.
- **Variants are reconciled, never wiped**: a variant id travels through carts and order lines, so removing one that appears on an order is refused ("set its stock to 0 instead").
- A **tag's facet is immutable**: it decides the query semantics (OR inside a facet, AND across facets), so moving a tag would silently change every saved filter.
- Products backing an artwork or a collection weapon are **excluded** from the generic product form: they have their own screens, which know about editions and provenance.
- ⚠️ **Drizzle qualifies columns in a raw `sql` fragment only when the outer query has a join.** In a single-table query the outer column comes out bare and Postgres binds it to the sub-query's own table — a correlated count then returns zero with no error. Counters here go through a join plus `count(distinct)`.
- ⚠️ **zod 4 refuses `.omit()` on a refined object at runtime** while the types still check. Base objects stay plain; refinements live on the derived schemas.
- ⚠️ **Known model tension, stated not hidden**: `artwork_prints.format_id` fixes a format at creation, while the client rule (11.7) shares the 25 numbers across formats with the buyer picking a size. Until that is settled the edition is numbered in the entry format, and an admin can re-format any still-available print.

## Catalogue media (story 7.5b)

One `media` table for every visual — product, artwork, series cover, artist portrait — because there were already four owners and there will be more.

- **Renditions are pre-generated at upload** (400 / 800 / 1400 px, WebP), never resized at the edge: storage has to stay provider-agnostic. Small images are never upscaled, so each row records the widths it actually has and the API returns a ready-made `srcset`.
- **`featuredImageUrl` (and `coverImageUrl`, `portraitUrl`) is written by the server** from the gallery's position 0. The column stays — cards, OG images, sitemap and llms.txt all read it — but it is no longer typed in: one source of truth for "which image is the main one".
- ⚠️ **The gallery does not punch a hole through story 11.5.** An `artwork` upload is watermarked and capped inside this pipeline, and the print-grade original is stored privately (admin-only, `no-store`). A test asserts ink is actually laid down.
- ⚠️ **The price of the polymorphic table**: no foreign key removes media rows when the owner goes. Every owner deletion — product, artwork, collection weapon, artist, series — calls `deleteMediaForOwner` explicitly, and a test locks it down. Without it every deletion would leave files in the bucket forever.
- **Hardened upload** (from 9.4b): sharp's decode is the real content check, `.rotate()` before metadata is stripped (EXIF GPS is a leak), WebP re-encode, no SVG, and the size cap enforced **in the handler** — `@fastify/multipart`'s per-request limits are inoperative (11.5).
- **Alternative text is required**, not optional. Reordering happens in one `PATCH /reorder` call: image-by-image would leave the gallery half-sorted and the main visual flickering.
- Deleting an image **closes the position gap**, because "position 0" only means something if the sequence has no holes.

## Profitability and third-party payouts (story 11.10)

Two people are paid on a sale, and the arrangement is the same shape for both: **Sylvain** (the shop sells his Gun Art prints on his behalf) and **Florian** (the gunsmiths buy collection pieces on his advice and pay him a commission when they sell). One today on each side, possibly several tomorrow — hence a `beneficiaries` table rather than two bespoke fields.

- **The margin subtracts the payout**, on purpose: `margin = price − cost − charges − after-sales provision − payout`. A margin that ignored what is owed to a third party would read as profit and would not be. Where no purchase price is recorded, the UI says the margin is a **ceiling**, not a result.
- **Charges** are a percentage *or* a flat amount (the amount wins), with a global `DEFAULT_CHARGES_PCT` fallback. ⚠️ `0` is an answer, not an absence: an article explicitly set to 0% does **not** fall back to the default.
- **After-sales provision**: `AFTER_SALES_PROVISION_PCT` % (default 2) of every sold line, frozen at the sale in `order_line_costs.after_sales_ht` and taken off before the advisor's share and the commission.
- **The rate is frozen at the sale**, exactly as `orders.items_json` freezes the price. Renegotiating a rate never rewrites what was owed on a past sale; the next sale takes the new rate.
- ⚠️ **Order lines do not live in `order_items`** (the table exists but the checkout does not use it) — they live in `orders.items_json`. A payout row therefore points at its line by `variant_id` or `print_id` and keeps its label.
- **Lifecycle**: `pending` at checkout (nothing is owed until the money lands) → `due` on payment → `paid` when an admin settles it → `cancelled` on a cancelled or fully refunded sale. A partial refund reduces the share pro rata, since refunds are recorded per order, not per line. **A settled payout is never re-touched**: money that left the account is a fact, not a projection.
- An artwork's beneficiary is the beneficiary of its **artist**; only the rate is renegotiable piece by piece. An artwork's profitability is quoted on the **dearest print** of the edition, and the screen says so.
- ⚠️ **No IBAN is stored**: that is one more piece of banking data to protect for a need nothing has expressed — payouts are settled outside the site, and a free-text note carries the modalities.
- Purchase prices, charges, margins and third-party shares are **admin-only**. No public route exposes any of them.

## Carrier tracking (story 11.9b)

Parcels can be marked delivered automatically, by asking the carrier. **Both providers are optional**: with no credentials nothing is polled and "delivered" stays an admin click, exactly as it was — a laptop, CI and a launch without carrier accounts all behave unchanged.

- **La Poste "Suivi v2"** (`LAPOSTE_OKAPI_KEY`, from [developer.laposte.fr](https://developer.laposte.fr), product *Suivi*). One key covers **Colissimo and Chronopost**: the service harmonises them behind a single tracking number.
- **Mondial Relay** (`MONDIAL_RELAY_ENSEIGNE` + `MONDIAL_RELAY_PRIVATE_KEY`). ⚠️ No public REST tracking API exists: this is their SOAP service, signed with an MD5 of the private key, and it returns **free-text French labels** rather than status codes. "Delivered" is therefore *read* rather than looked up — `interpret.ts` holds that rule, on its own, tested, and it errs towards "still travelling" on anything it does not recognise.
- **The move is one-way**, `shipped` → `delivered`. A carrier reporting "in transit" never undoes a delivery an admin recorded by hand.
- ⚠️ **An unanswered question is not an answer**: a carrier that is down, rate-limiting us or refusing our key leaves the parcel exactly as it is. Nothing is dated, nothing is marked, and the next pass asks again.
- Automatic deliveries are audited as **`system`**, never as an admin: nobody clicked, and the trail has to say what closed the parcel.
- **Scheduling**: in-process every `TRACKING_POLL_INTERVAL_MINUTES` (180 by default, 0 disables, always off under test), or `pnpm --filter @armurier/api tracking:sync` from an external cron — the same pattern as the legal-document SLA check. An admin who will not wait for the next pass has a **"Rafraîchir le suivi"** button; when no carrier can be asked, it says so rather than doing nothing.

## Supplier catalogue import (story 12.2)

The goal is a one-off bulk load of the suppliers' catalogues, with an import path that stays in place for each new supplier. It is **not** a synchronisation.

- **Collection** runs locally, never in production. `tools/catalog-collect` reads the suppliers' public product sheets politely: it honours `robots.txt`, throttles its requests and caches every page. It reconciles them with each supplier's price list and writes a **triage `.xlsx`**. See its [README](tools/catalog-collect/README.md).
- **Import** happens at `/admin/imports`, from an `.xlsx` or `.csv` file:
  - **Dry-run preview**: shows, row by row, what will be created, updated or refused, and why.
  - **Commit**: accepted only for the exact file that was previewed (SHA-256), and applied in one transaction.
- ⚠️ **The legal category is never inferred.** A row kept without one is refused. `requiresLegalVerification` and the parcel count are derived server-side, as in the product form.
- **Idempotent.** The key is (supplier, supplier reference). Re-importing a row updates the product instead of duplicating it:
  - fields a human may have edited are filled only if empty, unless "overwrite" is ticked;
  - the supplier's price always follows the new file.
- **New products arrive unpublished.**
- **Images** are queued (`catalog_import_images`) and downloaded after the response:
  - they go through the admin upload pipeline (sharp decoding, metadata stripped, every width rendered);
  - `safeGet` refuses private, loopback and metadata addresses at connect time and on every redirect;
  - `pnpm --filter @armurier/api catalog:images` resumes the queue after a restart;
  - failed images can be retried from the import history.

## CGV and order confirmation (story 12.1)

- The CGV text lives **once**, as data, in `packages/shared/src/terms-content.ts`: `/cgv` renders it, and so does the order confirmation e-mail — the law wants the accepted terms on a **durable medium** (Code conso. L221-13), which a link to a changeable page is not.
- ⚠️ **Any change to the wording bumps `CURRENT_TERMS_VERSION`** (`packages/shared/src/terms.ts`). The checkout sends the version the customer ticked; the API refuses any other (409 `TermsOutdated`) and stores it on the order (`terms_version`, `terms_accepted_at`).
- The seller's legal identity (`packages/shared/src/legal-identity.ts`) feeds the legal notice, the CGV, the privacy policy and the e-mail; a missing fact shows as a highlighted placeholder, and a test refuses to mark those pages reviewed while one is missing.
- **Confirmation e-mail**: sent in the background after the order commits, at most once (`orders.confirmation_sent_at` is claimed before sending, released on failure). A retry pass re-sends what the provider refused: in-process every `ORDER_CONFIRMATION_RETRY_MINUTES` (15 by default, 0 disables, off under test), or `pnpm --filter @armurier/api orders:confirmations` from an external cron.

## E-mails in development

`docker-compose.dev.yml` runs **Mailpit**, and `apps/api/.env.example` points at it by default (SMTP on **1025**, web UI on **<http://localhost:8025>**). Read what the app sent there. ⚠️ Reaching the real OVH relay is a deliberate `.env` edit — never the default — so a smoke test that ships a parcel cannot mail a real customer.

## Engineering principles

1. **Tests-first** — Vitest on every feature; no merge without a test.
2. **DRY** — Shared types/validation/constants live in `packages/shared`.
3. **Security by design** — Zod at boundaries, RBAC, argon2id, audit log.
4. **90-day dependency policy** — No dependency newer than 90 days (except security fixes). Enforced by Renovate.
5. **BMAD** — Stories with acceptance criteria, plan before code, living docs.
6. **Multi-machine** — State lives in the repo (`BACKLOG.md`, `docs/`), not in local memory.

## Workflow

1. Read `BACKLOG.md` to identify the next story.
2. Create a branch `feat/<story-id>-short-desc` from `main`.
3. Write the tests, then the code, then make sure `pnpm verify` is green.
4. Update the BACKLOG (tick the item, add new findings at the bottom).
5. Commit using conventional commits and open a PR referencing the story.

See `docs/ADR/` for the structural decisions.

## Local cohabitation

If you run other Docker projects on the same machine:

- Dev Postgres on **5435** (5432–5434 are often taken).
- Dev API on **8081**.
- Front on **3000** (Nuxt default).
- Mailpit on **1025** (SMTP) and **8025** (web UI).

Adjust `apps/api/.env` and `docker-compose.dev.yml` if you hit a conflict.
