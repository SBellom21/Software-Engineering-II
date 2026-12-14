# Decisions

One short entry each. Add new ones at the end.

- **2026-12-01 · Match + OfficialRequest in one transaction.** Accepting a like creates both
  (origin = MATCH, sentBy = SYSTEM). Architecture doc and schema win over Workshop 2 mockup 08.
- **2026-12-01 · Client: Expo app shown via Expo web export.** Easiest to demo in a browser.
  Workshop 2 section 1.1 ("responsive web application") is ignored.
- **2026-12-01 · Visibility weights are multipliers, not percentages.** Seed v1 = 1.00 / 15.00 / 2.00
  (PLAN_RELEASES). Workshop 2 mockup 17 (60/25/15) is obsolete.
- **2026-12-01 · Add `title`, `areaM2`, `floor` to `Property`.** Nullable, via migration.
  Shown in the mockups but missing from the schema.
- **2026-12-01 · Expo web setup needs pnpm hoisting.** `.npmrc` with `node-linker=hoisted`
  (expo-router 4.0.22 requires `query-string` without declaring it), plus direct deps
  `react-dom`, `react-native-web`, `@babel/runtime` and `query-string` in
  `apps/mobile-public`, and `"web"` in its `app.json` `platforms`. No framework changes.
  `query-string` must stay on 7.x (CJS): expo-router 4 loads it with `require()` and calls
  `stringify` on the result; versions 8–10 are ESM-only and break with
  "queryString.stringify is not a function".
- **2026-12-03 · Property score recalculation.** Price part (40 pts) compares against the
  neighborhood average only with 5+ comparable AVAILABLE properties; otherwise a fixed
  middle value (26/40). When a publish makes the neighborhood count a multiple of 5, all its
  properties are recalculated. Edits recalculate the property's own score; neither edits nor
  deactivations recalculate the rest of the neighborhood (known limitation).
- **2026-12-07 · Deactivating a property, in one transaction:** PENDING likes become REJECTED
  silently, ACTIVE requests become CLOSED, existing matches are kept; decide() rejects ACCEPT
  with 409 when the property is not AVAILABLE. An ACTIVE lease blocks deactivation (409).
- **2026-12-13 · Property rules: typed write format.** `PropertyRuleInputSchema` now validates
  on write: `PETS`/`SMOKERS` must be `ALLOWED`/`NOT_ALLOWED` (the old `SI`/`NO` was the
  wizard's typo-prone free text), `MAX_OCCUPANTS` 1–20 and `MIN_CONTRACT_DURATION` 1–60 as
  integers in text (VARCHAR stays). The read schema (`PropertyRuleSchema`) still accepts any
  string so legacy rows keep rendering; `propertyRuleToText()` is the single place that turns a
  rule into Spanish, tolerant of `SI`/`NO` (unknown values read as "not allowed").
- **2026-12-13 · Photos: 3–6 https URLs required to publish.** `CreatePropertySchema.photos`
  is now required with `PHOTOS_MIN = 3` / `PHOTOS_MAX = 6` and every `storageRef` must start
  with `https://` (no S3 upload in the prototype, so the "photo" is just a URL). The wizard
  blocks advancing from the Fotos step with fewer than 3 and offers "Usar fotos de ejemplo"
  (three `picsum.photos` seeds). Editing (PATCH) still omits `photos` entirely.
- **2026-12-13 · Edit reuses the publish wizard (`/landlord/publish?id=`).** The card's
  "Editar" button opens the same 5-step wizard prefilled from the cached
  `GET /landlord/properties` (no new endpoint); the Fotos step is skipped and the submit is
  `PATCH` parsed with `UpdatePropertySchema`. `LandlordProperty.questionnaire` (nullable) was
  added to the response so the wizard can prefill the questionnaire — `listMine` gets it from
  a `surveyResponses` relation include in the **same** query (no N+1); publish/update pass the
  questionnaire they just wrote. Deactivated properties are not editable (409, BR-08).
- **2026-12-13 · Deactivate from the list with `ConfirmModal` (no `Alert`/`window.confirm`).**
  `POST /landlord/properties/:id/deactivate` from the card's "Desactivar" button; the modal
  carries the `loading` state (no double submit) and the API error inline (`LEASE_ACTIVE`,
  `PROPERTY_DEACTIVATED`, `PROPERTY_NOT_FOUND` mapped in `errors.ts`). The card hides both
  actions (Editar/Desactivar) once the status is DEACTIVATED.

## Pending

- Own-property exclusion in the swipe feed compares user ids. A person with two accounts
  (BR01, one per role) would see their own property in the feed of their tenant account.
  Edge case, does not affect the demo.
- Scope: reduced prototype or the 5 releases of PLAN_RELEASES. This also decides zones
  (neighborhood text vs PostGIS), verification (manual vs Gmail/KYC), chat (polling vs Socket.IO)
  and who is notified on Match.
- Index `uq_official_requests_active` (one ACTIVE official request per tenant+property): when the
  `origin=SEARCH` endpoint is implemented, `decide()` must handle the collision with this index
  (P2002) and define whether the previous request is CLOSED or the API answers 409. The swipe feed
  currently hides properties that already have an ACTIVE request for the tenant.