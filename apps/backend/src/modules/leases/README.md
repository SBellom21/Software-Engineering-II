# Módulos leases + ratings (R5, Edwin)

| Archivo                                            | Qué hace                                                                                                                                                         |
| -------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `leases.controller.ts` / `.service.ts`             | `POST /leases`, `GET /leases`, `GET /leases/:id`, `POST /leases/:id/confirm`, `POST /leases/:id/end`.                                                            |
| `../ratings/ratings.controller.ts` / `.service.ts` | `POST /leases/:id/ratings`, `GET /ratings/tenants/:id`, `GET /ratings/properties/:id`, `GET /users/me/ratings` y los resúmenes de las vistas `*_rating_summary`. |

- Cualquiera de las partes propone el arriendo desde una solicitud oficial ACTIVE (cuenta como su confirmación).
  Con ambas confirmaciones pasa a ACTIVE: inmueble OCCUPIED y solicitud CLOSED, protegido por los índices
  `uq_leases_active_*` (409 `LEASE_ACTIVE_CONFLICT`).
- `end`: ACTIVE → ENDED (endDate entre el inicio y hoy en Bogotá); el inmueble vuelve a AVAILABLE si seguía OCCUPIED.
- Calificación 1-5 + comentario opcional, solo con el arriendo ENDED (BR-41, también lo exige el trigger
  `trg_ratings_lease_ended`), una vez por parte e inmutable. TENANT califica el inmueble; LANDLORD al inquilino.

## Para otros módulos

- VisibilityScore: importar `RatingsModule` y usar `RatingsService.getTenantSummaries(ids)` /
  `getPropertySummaries(ids)` (Map id → `{ avgStars, totalRatings }`; la vista da 5.00 sin calificaciones).
- Borrado de 48 h (Tomás): `LeasesService.hasActiveLease({ id, role })`.
