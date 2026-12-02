-- Un par (tenant_id, property_id) solo puede tener UNA solicitud oficial ACTIVE.
-- Índice único PARCIAL: Prisma no puede expresarlo (AGENTS.md) -> SQL crudo.
-- Ojo: al implementar el endpoint origin=SEARCH, decide() debe manejar el choque
-- con este índice (P2002) -> ver docs/decisions.md (pendiente).
CREATE UNIQUE INDEX "uq_official_requests_active"
  ON "official_requests" ("tenant_id", "property_id")
  WHERE "status" = 'ACTIVE';
