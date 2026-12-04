import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

// Seed v1 aprobado en docs/decisions.md (multiplicadores, no porcentajes).
const SEED_WEIGHTS = { scoreWeight: 1.0, verifiedBonus: 15.0, starsWeight: 2.0 };
// Usuario ADMIN de solo desarrollo: no tiene passwordHash ni credenciales;
// existe únicamente para satisfacer las FK obligatorias updated_by.
const SEED_ADMIN_EMAIL = 'seed-admin@arriendosbogota.local';

// Escala aprobada del cuestionario PROPERTY (PLAN_RELEASES 2.2 / calculatePropertyScore).
// weights es documentación auditable; el cálculo vive en scoring/domain.
const PROPERTY_SCORE_WEIGHTS = {
  priceVsNeighborhood: {
    max: 40,
    bands: [
      { maxRatio: 0.85, points: 40 },
      { maxRatio: 0.95, points: 34 },
      { maxRatio: 1.05, points: 26 },
      { maxRatio: 1.2, points: 15 },
      { above: 1.2, points: 4 },
      { fallback: 'comparables < 5 o sin promedio', points: 26 },
    ],
  },
  spaces: { max: 25, bedroomsAtLeast2: 6, bathroomsAtLeast2: 5, livingRoom: 4, diningRoom: 4, parking: 6 },
  condition: { max: 15, NEW_OR_REMODELED: 15, GOOD: 10, REGULAR: 5 },
  lighting: { max: 10, EXCELLENT: 10, GOOD: 7, BASIC: 3 },
  security: { max: 10, FULL: 10, PARTIAL: 6, BASIC: 3 },
} as const;

async function ensureSeedAdmin() {
  const existing = await prisma.user.findFirst({
    where: { email: SEED_ADMIN_EMAIL, role: 'ADMIN' },
  });
  if (existing) {
    return existing;
  }
  return prisma.user.create({
    data: {
      email: SEED_ADMIN_EMAIL,
      fullName: 'Seed Admin (desarrollo)',
      role: 'ADMIN',
      passwordHash: null,
    },
  });
}

async function seedRankingWeight(adminId: bigint): Promise<void> {
  const existingActive = await prisma.rankingWeight.findFirst({ where: { active: true } });
  if (existingActive) {
    console.log('RankingWeight activo ya existe; seed omitido (idempotente).');
    return;
  }

  await prisma.rankingWeight.create({
    data: {
      scoreWeight: SEED_WEIGHTS.scoreWeight,
      verifiedBonus: SEED_WEIGHTS.verifiedBonus,
      starsWeight: SEED_WEIGHTS.starsWeight,
      active: true,
      updatedBy: adminId,
    },
  });
  console.log('RankingWeight v1 sembrado: 1.00 / 15.00 / 2.00.');
}

async function seedPropertyScoringModel(adminId: bigint): Promise<void> {
  const existingActive = await prisma.scoringModel.findFirst({
    where: { target: 'PROPERTY', active: true },
  });
  if (existingActive) {
    console.log('ScoringModel PROPERTY activo ya existe; seed omitido (idempotente).');
    return;
  }

  await prisma.scoringModel.create({
    data: {
      target: 'PROPERTY',
      version: 1,
      weights: PROPERTY_SCORE_WEIGHTS,
      active: true,
      updatedBy: adminId,
    },
  });
  console.log('ScoringModel PROPERTY v1 sembrado (cuestionario inmueble 100 pts).');
}

async function main(): Promise<void> {
  const admin = await ensureSeedAdmin();
  // Piezas independientes: una ya existente no impide sembrar la otra.
  await seedRankingWeight(admin.id);
  await seedPropertyScoringModel(admin.id);
}

main()
  .catch((error: unknown) => {
    console.error('Error ejecutando seed:', error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
