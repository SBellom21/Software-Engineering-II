# AGENTS.md — Arriendos Bogotá D.C. Monorepo

## Layout
pnpm workspaces + Turborepo. Apps: `apps/backend` (NestJS), `apps/mobile-public`, `apps/mobile-admin` (Expo). Shared contracts: `packages/api-types`.

## Commands (run from repo root unless noted)
- Install: `pnpm install`
- Build all: `pnpm build`
- Lint: `pnpm lint` (includes module-boundary rules)
- Typecheck: `pnpm typecheck`
- Test: `pnpm test`
- Backend dev: `pnpm dev:backend` (port 3000)
- Mobile public: `pnpm dev:mobile-public`
- Mobile admin: `pnpm dev:mobile-admin`
- Format: `pnpm format` / `pnpm format:check`

Backend (`apps/backend`):
- `pnpm prisma:generate`, `pnpm prisma:migrate`
- `pnpm dev`, `pnpm build`, `pnpm lint`, `pnpm typecheck`, `pnpm test`

## Database commands
- Apply migrations: `pnpm --filter @arriendos/backend exec prisma migrate deploy`
- Seed (idempotent): `pnpm --filter @arriendos/backend exec prisma db seed`
  (there is no `seed` script; it lives under `prisma.seed`).
- Tests that need the DB require `.env` sourced: `set -a && source .env && set +a`.

## Infrastructure
- `docker compose up -d postgres` → Postgres 16 + PostGIS on :5432 (user/pass/db: arriendos / arriendos_dev_pass / arriendos_db)
- MinIO service is defined but the image may be unavailable; backend runs without it.
- Apply schema: `pnpm --filter @arriendos/backend prisma:migrate` (or `prisma migrate deploy`)

## Env
Copy `.env.example` to `.env`. Required: `DATABASE_URL`. Optional: JWT secrets, S3, Gmail, Expo push token.

## Architecture
- Modular monolith under `/api/v1`. Implemented: auth (JWT, refresh rotation, roles), interactions
  (swipe, likes inbox, decision, history), properties (publish, list, edit, deactivate, swipe-feed),
  scoring (visibility, property and tenant scores, `POST /tenant/survey`). Still stubs: chat,
  notifications, leases, moderation, verification, users.
- Never import another module's internals; use its exported public API/contracts.
- Domain code under `scoring/domain` and `interactions/domain` stays pure (no imports of
  backend modules/common/infra), enforced by eslint `boundaries/element-types` (RNF-06).
  Any new domain folder needs its own boundaries element. Never disable or weaken the rule.
- Shared contracts live in `packages/api-types` (`@arriendos/api-types`); backend and
  mobiles depend on it. Validate all input with its Zod schemas; no other validation libraries.
- Do not add dependencies, frameworks, CQRS or new patterns without asking.

## Data model notes (apps/backend/prisma/schema.prisma)
- 24 models: the 18 core tables from Workshop 2 plus 6 auxiliary ones (BogotaZone,
  RefreshToken, UserPushToken, DataDeletionRequest, GmailIngestedMessage, AuditLog).
  The auxiliary ones are out of scope for the prototype (RefreshToken only if auth needs it).
- All ids are `BigInt`. Never convert to `Number`. Serialize ids as strings in API
  responses and in `api-types` schemas. Handle `Decimal` (price) explicitly too.
- Prisma cannot read/write `Unsupported(...)` geography columns (`Property.location`,
  `BogotaZone.geom/centroid`). Leave them null; use `neighborhood` text.
- Prisma cannot express CHECK constraints, partial unique indexes or triggers. They live
  as raw SQL in `apps/backend/prisma/migrations`. Look there before assuming a DB-level
  guard exists, and add any new one as a raw SQL migration.
- Passes have no table: a pass exists only as `InteractionLog(action = PASS)`. The swipe
  feed must exclude properties the tenant already liked or passed.
- One person with both roles = two `User` rows. `(email, role)` must be unique;
  `googleId` must NOT be unique.
- Pending schema work (migration): add nullable `title`, `areaM2`, `floor` to `Property`
  (shown in the mockups). Prevent two ACTIVE official requests for the same tenant+property.

## Source of truth (precedence, highest first)
1. Business rules BR01–BR23 (`docs/workshop2`).
2. Architecture document (`docs/architecture`): stack, modules, transactions.
3. The real `schema.prisma`. Change it only via migration, and only if it violates a business rule.
4. Workshop 2 class diagrams and mockups: guidance only, not contracts.
   Do not mirror their OO classes (e.g. `Tenant.swipe()`); put logic in services and pure domain code.
- Any conscious deviation from the docs goes in `docs/decisions.md` (one short entry each).

## Decisions already made
- Accepting a like = ONE database transaction that creates the Match AND the
  OfficialRequest (origin = MATCH, sentBy = SYSTEM, matchId set). The tenant does not
  send it manually. That request enables the chat.
- A request can also originate from search (origin = SEARCH, sentBy = TENANT).
- Enforce rules in domain/application services; DB constraints are a safety net, not the only check.
- Client to deliver: Expo app shown via Expo web export (browser) for easy demos;
  Expo Go on a phone as an alternative. Do not build a separate web app.
- Verification is manual in the prototype: admin approves/rejects through API (Swagger).

## Business rules to enforce in code
- Role checks: only TENANT likes/requests; only the property owner decides likes;
  only ADMIN changes ScoringModel/RankingWeight. SUSPENDED/BLOCKED accounts cannot act.
- Like creation: `rulesConfirmed` must be true, property must be AVAILABLE, tenant must
  have a `profileScore` (BR19). One like per tenant+property.
- Like decision: only if status is PENDING; immutable afterwards.
  - Accept: in one transaction set status ACCEPTED + `decidedAt`, create Match, create
    OfficialRequest, write InteractionLog (ACCEPT, MATCH), create Notification MATCH for the tenant.
  - Reject: set REJECTED + `decidedAt`, write InteractionLog REJECT. No notification.
- A reject or pass is never visible to the tenant. Tenant-facing DTOs and history must
  map REJECTED to "no reply yet" (same as PENDING). Never expose REJECT to tenants.
- Official request from search: requires `rulesConfirmed = true`; at most one ACTIVE
  request per tenant+property.
- Chat: only on an ACTIVE official request, only between its tenant and the property
  owner. Set `showDisclaimer` at send time when the tenant OR the property is not verified.
  Polling is acceptable instead of Socket.IO.
- Property: landlord must have role LANDLORD; no verification required to publish;
  editing updates the same row; deactivating sets `DEACTIVATED`.
- Scores: both 0–100, always present after onboarding (BR19). New scoring models are new
  versions, one active per target; old SurveyResponses keep their model (BR22).
  Price/Quality compares against the average price of the same neighborhood
  (and bedrooms if enough data); `BogotaZone.referenceAvgPrice` is optional.
- Visibility score (approved v1, `PLAN_RELEASES_Y_ASIGNACION_EQUIPO`): weights are plain
  multipliers, NOT percentages, and do not need to sum to 100.
  `visibility = score * scoreWeight + (verified ? 1 : 0) * verifiedBonus + avgStars * starsWeight`
  Seed v1: `scoreWeight = 1.00`, `verifiedBonus = 15.00`, `starsWeight = 2.00`.
  `score` is `profileScore` (tenant) or `priceQualityScore` (property); `avgStars` is 1–5.
  The result is only for ordering (max ≈ 125), never shown as a 0–100 score.
  Use the existing `calculateVisibilityScore` in `scoring/domain`; do not reimplement it.
  Read the active `RankingWeight` row (one active at a time); never hardcode the numbers.
  Landlord inbox, likes and listings are ordered by it, highest first.
  The 60/25/15 percentages in Workshop 2 mockup 17 are obsolete; note in `docs/decisions.md`.
- Ratings: only when the lease is ENDED, one per author per lease, stars 1–5.
  Tenant rates the property, landlord rates the tenant. No ratings: API returns `null`
  (UI shows "New user"); ranking treats it as 5 stars like Workshop 2.
- Every action (like, pass, accept, reject, match, request) writes an InteractionLog
  inside the same transaction as the action. Users only read their own history.

## Scope (prototype)
In scope, in this order: auth (simple JWT), properties + rules, tenant questionnaire/score,
swipe/like, landlord inbox (ordered by score) with accept/reject, match + official request
(single transaction), chat.
Then continue with leases, ratings, verification, moderation, push, admin app.
Admin actions (approve verification, change weights) may be done via API/Swagger.
Out of scope unless told otherwise: Gmail ingestion, KYC vault, MFA/biometrics,
screenshot blocking, geospatial zones, data-deletion flow, scale/availability targets.

## Workflow
- Change only what the task requires; mention unrelated issues, do not fix them.
- Domain logic needs unit tests (≥80% coverage on domain code). Rules above need tests,
  especially like decision immutability and the accept transaction.
- Work directly on `desarrollo-backend-1.0`, one small commit per deliverable, with lint,
  typecheck and tests passing before each commit. No feature branches.

## Verify before finishing
`pnpm lint` → `pnpm typecheck` → `pnpm test` (all must pass; backend scoring coverage gate ≥80%).