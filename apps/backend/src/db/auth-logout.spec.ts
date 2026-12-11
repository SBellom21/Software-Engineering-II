import { HttpException } from '@nestjs/common';
import { PublicRegisterRole, RegisterDto } from '@arriendos/api-types';
import { Prisma, PrismaClient } from '@prisma/client';
import { JwtService } from '@nestjs/jwt';
import { AuthService } from '../modules/auth/auth.service';
import { TokenService } from '../modules/auth/token.service';

/**
 * Integración de POST /auth/logout contra Postgres real.
 * - Se OMITE con mensaje visible si falta DATABASE_URL.
 * - Todo lo que inserta vive en una transacción con ROLLBACK (sin basura).
 * - Idempotente y opaca: un token desconocido/ajeno/ya revocado responde igual.
 */

const dbUrl = process.env.DATABASE_URL;
if (!dbUrl) {
  console.warn(
    '[spec auth-logout] OMITIDO: falta DATABASE_URL (sourcea el .env raíz del repo antes de correr los tests).',
  );
}
const jwtSecret = process.env.JWT_ACCESS_SECRET;
if (dbUrl && !jwtSecret) {
  console.warn(
    '[spec auth-logout] OMITIDO: falta JWT_ACCESS_SECRET (turbo lo reenvía vía turbo.json "env").',
  );
}
const describeDb = dbUrl && jwtSecret ? describe : describe.skip;

jest.setTimeout(30_000);

class RollbackSignal extends Error {
  constructor(readonly value: unknown) {
    super('rollback solicitado');
  }
}

describeDb('logout con Postgres (rollback)', () => {
  let prisma: PrismaClient;
  let jwt: JwtService;

  beforeAll(async () => {
    prisma = new PrismaClient();
    jwt = new JwtService({
      secret: jwtSecret,
      signOptions: { expiresIn: Number(process.env.JWT_ACCESS_TTL_SECONDS ?? 900) },
    });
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

  const registerDto = (prefix: string): RegisterDto => ({
    role: PublicRegisterRole.TENANT,
    fullName: 'Logout Integracion',
    email: `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2)}@test.local`,
    birthDate: '1990-01-01',
    password: 'secreto123',
    privacyPolicyVersion: '2026-01',
  });

  it('logout revoca el refresh (revokedAt) y el refresh posterior responde 401', async () => {
    const result = await withRollback(async (tx) => {
      const tokens = new TokenService(tx as never, jwt);
      const auth = new AuthService(tx as never, tokens);
      const input = registerDto('auth-logout');
      const created = await auth.register(input);
      const pair = await auth.login({
        email: input.email,
        password: input.password,
        role: PublicRegisterRole.TENANT,
      });

      await auth.logout({ refreshToken: pair.refreshToken }, created.id);

      const row = await tx.refreshToken.findFirst({
        where: { user: { email: input.email } },
      });

      let refreshError: unknown = null;
      try {
        await auth.refresh({ refreshToken: pair.refreshToken });
      } catch (caught) {
        refreshError = caught;
      }

      return { row, refreshError };
    });

    expect(result.row?.revokedAt).not.toBeNull();
    expect(result.refreshError).toBeInstanceOf(HttpException);
    expect((result.refreshError as HttpException).getStatus()).toBe(401);
    expect((result.refreshError as HttpException).getResponse()).toMatchObject({
      code: 'AUTH_REFRESH_INVALID',
    });
  });

  it('idempotente y opaca: repetir, token desconocido y token ajeno no cambian nada', async () => {
    const result = await withRollback(async (tx) => {
      const tokens = new TokenService(tx as never, jwt);
      const auth = new AuthService(tx as never, tokens);

      const owner = registerDto('auth-logout-owner');
      const createdOwner = await auth.register(owner);
      const ownerPair = await auth.login({
        email: owner.email,
        password: owner.password,
        role: PublicRegisterRole.TENANT,
      });

      const other = registerDto('auth-logout-other');
      await auth.register(other);
      const otherPair = await auth.login({
        email: other.email,
        password: other.password,
        role: PublicRegisterRole.TENANT,
      });

      // 1) primera revocación
      await auth.logout({ refreshToken: ownerPair.refreshToken }, createdOwner.id);
      // 2) segunda llamada con el MISMO token: sin error (idempotente)
      await auth.logout({ refreshToken: ownerPair.refreshToken }, createdOwner.id);
      // 3) token desconocido: sin error, misma respuesta
      const unknown = await auth.logout(
        { refreshToken: '1.no-existe-aaaaaaaaaaaaaaaaaaaaaaaaaa' },
        createdOwner.id,
      );
      // 4) token de OTRO usuario: no lo revoca (el where lleva el userId)
      await auth.logout({ refreshToken: otherPair.refreshToken }, createdOwner.id);

      const ownerRows = await tx.refreshToken.findMany({
        where: { user: { email: owner.email } },
      });
      const otherRow = await tx.refreshToken.findFirst({
        where: { user: { email: other.email } },
      });

      // El refresh del dueño ya no sirve…
      let ownerRefresh: unknown = null;
      try {
        await auth.refresh({ refreshToken: ownerPair.refreshToken });
      } catch (caught) {
        ownerRefresh = caught;
      }
      // …pero el del otro usuario sigue vivo.
      const otherRotated = await auth.refresh({ refreshToken: otherPair.refreshToken });

      return { unknown, ownerRows, otherRow, ownerRefresh, otherRotated, otherPair };
    });

    expect(result.unknown).toBeUndefined();
    expect(result.ownerRows).toHaveLength(1);
    expect(result.ownerRows[0]?.revokedAt).not.toBeNull();
    expect(result.ownerRefresh).toBeInstanceOf(HttpException);
    expect(result.otherRow?.revokedAt).toBeNull();
    expect(result.otherRotated.refreshToken).not.toBe(result.otherPair.refreshToken);
    expect(result.otherRotated.tokenType).toBe('Bearer');
  });

  it('no deja basura: no quedan usuarios ni refresh tokens de esta prueba', async () => {
    const users = await prisma.user.count({ where: { email: { startsWith: 'auth-logout' } } });
    const tokens = await prisma.refreshToken.count({
      where: { user: { email: { startsWith: 'auth-logout' } } },
    });
    expect(users).toBe(0);
    expect(tokens).toBe(0);
  });
});
