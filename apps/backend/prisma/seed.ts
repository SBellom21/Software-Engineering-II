import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

// Seed v1 aprobado en docs/decisions.md (multiplicadores, no porcentajes).
const SEED_WEIGHTS = { scoreWeight: 1.0, verifiedBonus: 15.0, starsWeight: 2.0 };
// Usuario ADMIN de solo desarrollo: no tiene passwordHash ni credenciales;
// existe únicamente para satisfacer la FK obligatoria ranking_weights.updated_by.
const SEED_ADMIN_EMAIL = 'seed-admin@arriendosbogota.local';

async function main(): Promise<void> {
  const existingActive = await prisma.rankingWeight.findFirst({ where: { active: true } });
  if (existingActive) {
    console.log('RankingWeight activo ya existe; seed omitido (idempotente).');
    return;
  }

  let admin = await prisma.user.findFirst({
    where: { email: SEED_ADMIN_EMAIL, role: 'ADMIN' },
  });
  if (!admin) {
    admin = await prisma.user.create({
      data: {
        email: SEED_ADMIN_EMAIL,
        fullName: 'Seed Admin (desarrollo)',
        role: 'ADMIN',
        passwordHash: null,
      },
    });
  }

  await prisma.rankingWeight.create({
    data: {
      scoreWeight: SEED_WEIGHTS.scoreWeight,
      verifiedBonus: SEED_WEIGHTS.verifiedBonus,
      starsWeight: SEED_WEIGHTS.starsWeight,
      active: true,
      updatedBy: admin.id,
    },
  });
  console.log('RankingWeight v1 sembrado: 1.00 / 15.00 / 2.00.');
}

main()
  .catch((error: unknown) => {
    console.error('Error ejecutando seed:', error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
