import { HttpException } from '@nestjs/common';
import { PublicRegisterRole, RegisterDto } from '@arriendos/api-types';
import { Prisma, PrismaClient } from '@prisma/client';
import { AuthService } from '../modules/auth/auth.service';

/**
 * Integración de POST /auth/register contra Postgres real.
 * - Se OMITE con mensaje visible si falta DATABASE_URL.
 * - Todo lo que inserta vive en una transacción con ROLLBACK (sin basura).
 */

const dbUrl = process.env.DATABASE_URL;
if (!dbUrl) {
  console.warn(
    '[spec auth-register] OMITIDO: falta DATABASE_URL (sourcea el .env raíz del repo antes de correr los tests).',
  );
}
const describeDb = dbUrl ? describe : describe.skip;

// bcrypt factor 12 en varios tests: con la suite completa en paralelo puede pasar de 5 s
jest.setTimeout(30_000);

class RollbackSignal extends Error {
  constructor(readonly value: unknown) {
    super('rollback solicitado');
  }
}

describeDb('register con Postgres (rollback)', () => {
  let prisma: PrismaClient;
  let usersBefore = 0;

  beforeAll(async () => {
    prisma = new PrismaClient();
    usersBefore = await prisma.user.count();
  });

  afterAll(async () => {
    await prisma?.$disconnect();
  });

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

  const dto = (overrides: Partial<RegisterDto> = {}): RegisterDto => ({
    role: PublicRegisterRole.TENANT,
    fullName: 'Integracion Auth',
    email: `auth-int-${Date.now()}-${Math.random().toString(36).slice(2)}@test.local`,
    birthDate: '1990-01-01',
    password: 'secreto123',
    privacyPolicyVersion: '2026-01',
    ...overrides,
  });

  // register no emite tokens: el stub evita requerir JwtService en estos tests
  const authFor = (tx: Prisma.TransactionClient) =>
    new AuthService(tx as never, { issuePair: jest.fn(), rotate: jest.fn() } as never);

  it('crea la cuenta con hash bcrypt y permite el MISMO email con otro rol (BR-01)', async () => {
    const result = await withRollback(async (tx) => {
      const service = authFor(tx);
      const input = dto();
      const created = await service.register(input);

      const row = await tx.user.findUnique({ where: { id: BigInt(created.id) } });
      const otherRole = await service.register({
        ...input,
        role: PublicRegisterRole.LANDLORD,
      });

      return { created, row, otherRole, email: input.email };
    });

    expect(result.created.role).toBe('TENANT');
    expect(result.row?.passwordHash).toMatch(/^\$2b\$12\$/);
    expect(result.row?.passwordHash).not.toBe('secreto123');
    // BR-01: una persona puede tener cuenta TENANT y LANDLORD con el mismo email.
    expect(result.otherRole.role).toBe('LANDLORD');
  });

  it('el segundo registro con el mismo email y rol responde 409 (BR-29)', async () => {
    const error = await withRollback(async (tx) => {
      const service = authFor(tx);
      const input = dto();
      await service.register(input);
      try {
        await service.register(input);
        return null;
      } catch (caught) {
        return caught;
      }
    });

    expect(error).toBeInstanceOf(HttpException);
    expect((error as HttpException).getStatus()).toBe(409);
    expect((error as HttpException).getResponse()).toMatchObject({
      code: 'BR_29_DUPLICATE_ROLE_ACCOUNT',
    });
  });

  it('el índice uq_users_email_role_active rechaza un INSERT duplicado en la DB', async () => {
    const code = await withRollback(async (tx) => {
      const input = dto();
      await tx.user.create({
        data: {
          email: input.email,
          fullName: input.fullName,
          birthDate: new Date(`${input.birthDate}T00:00:00Z`),
          role: 'TENANT',
          passwordHash: '$2b$12$valorfijo',
          privacyPolicyVersion: input.privacyPolicyVersion,
        },
      });
      try {
        await tx.user.create({
          data: {
            email: input.email.toUpperCase(),
            fullName: input.fullName,
            role: 'TENANT',
            passwordHash: '$2b$12$valorfijo',
          },
        });
        return 'sin-error';
      } catch (caught) {
        return (caught as { code?: string }).code ?? 'desconocido';
      }
    });

    expect(['P2002', '23505']).toContain(code);
  });

  it('no deja basura: el conteo de users vuelve al inicial', async () => {
    expect(await prisma.user.count()).toBe(usersBefore);
  });
});
