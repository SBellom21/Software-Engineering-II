# Módulo interactions (R2 y R4, Edwin)

| Archivo                                           | Qué hace                                                                                      |
| ------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| `official-requests.controller.ts` / `.service.ts` | R2: `POST /official-requests` y `GET /landlord/official-requests`.                            |
| `swipe.controller.ts` / `.service.ts`             | R4: `GET /properties/swipe-feed`, `POST /properties/:id/swipe`, `GET /users/me/interactions`. |
| `interactions.module.ts`                          | Registra ambos; importa `RatingsModule` para el `avg_stars` del VisibilityScore.              |

## R2

- `POST /official-requests` (TENANT): BR-40 → 422, inmueble inexistente → 404, BR-48 → 409, BR-33 → 403,
  duplicado ACTIVE → 409 `OFFICIAL_REQUEST_ALREADY_ACTIVE`. Transacción Serializable. Crea `origin=SEARCH`,
  `sent_by=TENANT` y registra `interaction_logs` (REQUEST, BR-20).
- `GET /landlord/official-requests` (LANDLORD): solicitudes ACTIVE de sus inmuebles por VisibilityScore DESC
  (`calculateVisibilityScore` de scoring + vista `tenant_rating_summary` + pesos activos o v1 1/15/2).
  `?propertyId=&limit=&offset=`. Sin email ni contacto del inquilino. `avgStars: null` = sin calificaciones.

## R4

- Feed: lote de 20 por cursor (`nextCursor`), solo AVAILABLE, sin inmuebles propios (BR-33) ni vistos
  (LIKE/PASS, con `NOT EXISTS` en SQL).
- Swipe: LEFT = PASS silencioso (BR-10). RIGHT exige `rulesConfirmed: true` (BR-09, 422) y crea Like PENDING.
  Cualquier segundo intento → 409 uniforme `SWIPE_ALREADY_RECORDED` (RNF-12).
- Historial: al TENANT nunca se le muestra status/decided_at de sus likes, ni ACCEPT/REJECT (RNF-12).

## Imprescindible para integrar

1. Tomás: declarar su ruta `GET /properties/:id` como `@Get(':id(\\d+)')` para que no capture `/properties/swipe-feed`.
2. Tomás: al aceptar un like, crear Match + solicitud `origin=MATCH`, `sent_by=SYSTEM` (el historial lo lee de ahí).
3. Santiago: pasar los esquemas Swipe/solicitudes a `packages/api-types` con esta misma forma.
