# AGENTS.md — Arriendos Bogotá D.C. Monorepo

## Layout and commands
pnpm workspaces + Turborepo. `apps/backend` (NestJS + Prisma), `apps/mobile-public` (Expo, the
client we deliver), `apps/mobile-admin` (Expo, out of scope), `packages/api-types` (shared Zod).
- Root: `pnpm install` · `pnpm lint` · `pnpm typecheck` · `pnpm test` · `pnpm dev:backend` (:3000)
- Web client: `cd apps/mobile-public && npx expo start --web --clear` (:8081;
  if Expo fails with `fetch failed`, prefix `EXPO_OFFLINE=1`). Build check: `npx expo export --platform web`.
- DB: `docker compose up -d postgres` (Postgres 16 + PostGIS :5432).
  Migrate: `pnpm --filter @arriendos/backend exec prisma migrate deploy`.
  Seed (idempotent, no `seed` script): `pnpm --filter @arriendos/backend exec prisma db seed`.
- Env: copy `.env.example` to `.env`. Tests and backend need it sourced:
  `set -a && source .env && set +a` (DATABASE_URL, JWT_*, CORS_ORIGINS). App: `EXPO_PUBLIC_API_URL`.
- `.npmrc` uses `node-linker=hoisted` (required by Expo web). If React or other deps appear twice,
  delete all `node_modules` and reinstall. `query-string` must stay on 7.x (CJS; expo-router 4).

## Architecture
- Modular monolith under `/api/v1`. Implemented: auth (JWT, refresh rotation, token_version,
  roles), interactions (swipe, likes inbox, decision, history), properties (publish, list, edit,
  deactivate, swipe-feed), scoring (visibility, property and tenant scores, `POST /tenant/survey`).
  Stubs: chat, notifications, leases, moderation, verification, users.
- Never import another module's internals; only its barrel (`modules/<name>/index.ts`).
- `scoring/domain` and `interactions/domain` stay pure, enforced by eslint
  `boundaries/element-types` (RNF-06). New domain folders need their own element. Never weaken it.
- Validate input only with Zod schemas from `@arriendos/api-types`.
- Do not add dependencies, frameworks or new patterns without asking.

## Data model notes (`apps/backend/prisma/schema.prisma`)
- Ids are `BigInt`: never `Number`; serialize as strings. Serialize `Decimal` (price) explicitly.
- Geography columns are `Unsupported(...)`: leave null, use `neighborhood` text.
- CHECKs, partial unique indexes, triggers and views live as raw SQL in `prisma/migrations`.
  Look there before assuming a DB guard exists; add new ones as raw SQL migrations.
- Passes have no table: only `InteractionLog(action = PASS)`.
- One person with both roles = two `User` rows; `(email, role)` unique; `googleId` not unique.
- Out of scope tables: BogotaZone, UserPushToken, DataDeletionRequest, GmailIngestedMessage, AuditLog.

## Source of truth (highest first)
1. Business rules BR01–BR23 (`docs/workshop2`). 2. Architecture (`docs/architecture`).
3. Real `schema.prisma`. 4. Workshop 2 diagrams and mockups (guidance only; no OO entity methods).
Conscious deviations go in `docs/decisions.md`, one short entry each.

## Business rules to enforce in code
- Roles: only TENANT likes/requests/answers the survey; only the property owner edits, deactivates
  and decides likes; only ADMIN changes scoring models and weights. SUSPENDED/BLOCKED cannot act.
- Like: `rulesConfirmed` true, property AVAILABLE, tenant has `profileScore` (BR19); one per
  tenant+property. Decision only from PENDING, immutable afterwards.
- Accept = ONE transaction: like ACCEPTED, Match, OfficialRequest (origin MATCH, sentBy SYSTEM),
  InteractionLogs ACCEPT + MATCH, Notification MATCH to the tenant. Reject: no notification.
- Tenants never see a rejection: REJECTED is shown like PENDING ("no reply yet").
- At most one ACTIVE official request per tenant+property.
- Chat: only on an ACTIVE request, only between its tenant and the owner; disclaimer when tenant
  or property is not verified. Polling is fine.
- Deactivating a property (one transaction): PENDING likes -> REJECTED silently, ACTIVE requests
  -> CLOSED, matches kept; blocked by an ACTIVE lease.
- Scores 0–100. New scoring models are new versions (BR22). Property price part compares with the
  neighborhood average (LOWER(TRIM())) only with 5+ comparables, else middle value.
- Visibility (only for ordering): use `calculateVisibilityScore` with the active `RankingWeight`
  (multipliers, seed 1.00/15.00/2.00); never hardcode. No ratings = 5 stars in ranking.
- Ratings: only after the lease is ENDED, one per author per lease.
- Every action writes its InteractionLog in the same transaction. Users read only their own history.

## Frontend rules (`apps/mobile-public`: Expo + React Native + react-native-web)
- For any screen or component, load and follow the skill `neumorphic-mobile-ui`
  (`.opencode/skills/neumorphic-mobile-ui/SKILL.md`).
- No web-only code (DOM, CSS files, Tailwind). Styles only via `src/theme.ts` tokens.
- Spanish UI. Dates shown DD/MM/AAAA, sent to the API as AAAA-MM-DD.
- Forms: error under each field (on blur and on submit), hints for strict formats, loading state
  and no double submit. Map API error `code` to Spanish messages.
- Shared pieces in `src/components`; screens only compose them. Every touchable has
  accessibilityRole and accessibilityLabel; contrast >= 4.5:1.

## Scope
Done or in progress: auth, properties, tenant survey, swipe/like, inbox, match + request.
Next: frontend screens, chat, neighborhood recalculation, `POST /auth/logout`.
Later: leases, ratings, verification, moderation, push, admin app (admin actions via Swagger).
Out of scope: Gmail ingestion, KYC vault, MFA/biometrics, geospatial zones, data deletion, scale targets.

## Workflow
- Work on `desarrollo-backend-1.0`, no feature branches. One small commit per deliverable,
  `git add` with explicit paths (never `git add .`). No push unless asked.
- Change only what the task requires; mention unrelated issues, do not fix them.
- TDD for domain logic (>= 80% coverage). Tests touching the DB clean up after themselves.
- Before each commit: `pnpm lint` -> `pnpm typecheck` -> `pnpm test` with `.env` sourced and
  0 skipped tests. Frontend changes also need `npx expo export --platform web`. 