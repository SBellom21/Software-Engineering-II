import { Prisma, PrismaClient } from '@prisma/client';

/**
 * Spec de integración (Postgres real): valida el índice único parcial
 * `uq_official_requests_active` — una sola solicitud ACTIVE por (tenant, property).
 *
 * - Se OMITE con mensaje visible si falta DATABASE_URL.
 * - Todo lo que inserta vive dentro de una transacción con ROLLBACK:
 *   no deja basura en la base.
 */

const dbUrl = process.env.DATABASE_URL;
if (!dbUrl) {
  console.warn(
    '[spec uq_official_requests_active] OMITIDO: falta DATABASE_URL (sourcea el .env raíz del repo antes de correr los tests).',
  );
}
const describeDb = dbUrl ? describe : describe.skip;

class RollbackSignal extends Error {
  constructor(readonly value: unknown) {
    super('rollback solicitado');
  }
}

describeDb('uq_official_requests_active (índice único parcial)', () => {
  let prisma: PrismaClient;

  beforeAll(() => {
    prisma = new PrismaClient();
  });

  afterAll(async () => {
    await prisma?.$disconnect();
  });

  /**
   * Ejecuta `fn` y fuerza el ROLLBACK: el RollbackSignal se lanza FUERA del
   * try (para que escape al callback y Prisma haga rollback), y se captura
   * fuera de la transacción para devolver el valor.
   */
  async function withRollback<T>(fn: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
    try {
      return await prisma.$transaction(async (tx) => {
        const value = await fn(tx);
        throw new RollbackSignal(value);
      });
    } catch (error) {
      if (error instanceof RollbackSignal) {
        return error.value as T;
      }
      throw error;
    }
  }

  async function createPair(tx: Prisma.TransactionClient) {
    const stamp = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const tenant = await tx.user.create({
      data: { email: `idx-tenant-${stamp}@test.local`, fullName: 'Idx Tenant', role: 'TENANT' },
    });
    const landlord = await tx.user.create({
      data: { email: `idx-landlord-${stamp}@test.local`, fullName: 'Idx Landlord', role: 'LANDLORD' },
    });
    const property = await tx.property.create({
      data: {
        landlordId: landlord.id,
        type: 'APARTMENT',
        address: 'Calle 1 # 2-3',
        city: 'Bogotá D.C.',
        neighborhood: 'Chapinero',
        price: new Prisma.Decimal('1000000'),
        bedrooms: 1,
        bathrooms: 1,
      },
    });
    return { tenant, property };
  }

  const request = (tenantId: bigint, propertyId: bigint, status: 'ACTIVE' | 'CLOSED') => ({
    tenantId,
    propertyId,
    origin: 'SEARCH' as const,
    sentBy: 'TENANT' as const,
    status,
    rulesConfirmed: true,
  });

  it('rechaza una segunda solicitud ACTIVE para el mismo tenant y propiedad', async () => {
    await expect(
      withRollback(async (tx) => {
        const { tenant, property } = await createPair(tx);
        await tx.officialRequest.create({ data: request(tenant.id, property.id, 'ACTIVE') });
        await tx.officialRequest.create({ data: request(tenant.id, property.id, 'ACTIVE') });
      }),
    ).rejects.toMatchObject({ code: 'P2002' });
  });

  it('permite una solicitud CLOSED junto a la ACTIVE del mismo par', async () => {
    const result = await withRollback(async (tx) => {
      const { tenant, property } = await createPair(tx);
      await tx.officialRequest.create({ data: request(tenant.id, property.id, 'ACTIVE') });
      await tx.officialRequest.create({ data: request(tenant.id, property.id, 'CLOSED') });
      return 'ok';
    });

    expect(result).toBe('ok');
  });

  it('permite la ACTIVE de otro tenant sobre la misma propiedad', async () => {
    const result = await withRollback(async (tx) => {
      const stamp = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
      const propertyOwner = await tx.user.create({
        data: { email: `idx-owner-${stamp}@test.local`, fullName: 'Idx Owner', role: 'LANDLORD' },
      });
      const property = await tx.property.create({
        data: {
          landlordId: propertyOwner.id,
          type: 'HOUSE',
          address: 'Carrera 4 # 5-6',
          city: 'Bogotá D.C.',
          neighborhood: 'Usaquén',
          price: new Prisma.Decimal('2000000'),
          bedrooms: 3,
          bathrooms: 2,
        },
      });
      for (let index = 0; index < 2; index += 1) {
        const tenant = await tx.user.create({
          data: { email: `idx-t${index}-${stamp}@test.local`, fullName: `Idx T${index}`, role: 'TENANT' },
        });
        await tx.officialRequest.create({ data: request(tenant.id, property.id, 'ACTIVE') });
      }
      return 'ok';
    });

    expect(result).toBe('ok');
  });
});
