-- Campos opcionales del inmueble mostrados en los mockups (AGENTS.md, pending schema work).
ALTER TABLE "properties" ADD COLUMN "title" VARCHAR(255);
ALTER TABLE "properties" ADD COLUMN "area_m2" DOUBLE PRECISION;
ALTER TABLE "properties" ADD COLUMN "floor" SMALLINT;
