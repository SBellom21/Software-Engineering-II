import { HttpException } from '@nestjs/common';
import { PublicRegisterRole, RegisterDto } from '@arriendos/api-types';
import { Prisma, PrismaClient } from '@prisma/client';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { AuthService } from '../modules/auth/auth.service';
import { TokenService } from '../modules/auth/token.service';

/**
 * Integración de login + rotación de refresh contra Postgres real.
 * - Se OMITE con mensaje visible si falta DATABASE_URL.
 * - Todo lo que inserta vive en una transacción con ROLLBACK (sin basura).
 */

const dbUrl = process.env.DATABASE_URL;
if (!dbUrl) {
  console.warn(
    '[spec auth-login] OMITIDO: falta DATABASE_URL (sourcea el .env raíz del repo antes de correr los tests).',
  );
}
const jwtSecret = process.env.JWT_ACCESS_SECRET;
if (dbUrl && !jwtSecret) {
  console.warn(
    '[spec auth-login] OMITIDO: falta JWT_ACCESS_SECRET (turbo lo reenvía vía turbo.json "env").',
  );
}
const describeDb = dbUrl && jwtSecret ? describe : describe.skip;

// bcrypt factor 12 en varios tests: con la suite completa en paralelo puede pasar de 5 s
jest.setTimeout(30_000);

class RollbackSignal extends Error {
  constructor(readonly value: unknown) {
    super('rollback solicitado');
  }
}

describeDb('login + refresh con Postgres (rollback)', () => {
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

  const registerDto = (): RegisterDto => ({
    role: PublicRegisterRole.TENANT,
    fullName: 'Login Integracion',
    email: `auth-login-${Date.now()}-${Math.random().toString(36).slice(2)}@test.local`,
    birthDate: '1990-01-01',
    password: 'secreto123',
    privacyPolicyVersion: '2026-01',
  });

  it('login entrega tokens válidos y el refresh rota (revoca + misma familyId)', async () => {
    const result = await withRollback(async (tx) => {
      const tokens = new TokenService(tx as never, jwt);
      const auth = new AuthService(tx as never, tokens);
      const input = registerDto();
      await auth.register(input);

      const pair = await auth.login({
        email: input.email,
        password: input.password,
        role: PublicRegisterRole.TENANT,
      });

      const payload = await jwt.verifyAsync<{ sub: string; role: string }>(pair.accessToken);
      const rotated = await auth.refresh({ refreshToken: pair.refreshToken });

      const rows = await tx.refreshToken.findMany({
        where: { user: { email: input.email } },
        orderBy: { id: 'asc' },
      });

      return { input, pair, payload, rotated, rows };
    });

    expect(result.payload.sub).toMatch(/^\d+$/);
    expect(result.payload.role).toBe('TENANT');
    expect(result.rows).toHaveLength(2);
    const [rotatedRow, freshRow] = result.rows;
    if (!rotatedRow || !freshRow) {
      throw new Error('se esperaban 2 refresh tokens');
    }
    expect(rotatedRow.revokedAt).not.toBeNull();
    expect(freshRow.revokedAt).toBeNull();
    expect(freshRow.familyId).toBe(rotatedRow.familyId);
    expect(freshRow.tokenHash).not.toBe(rotatedRow.tokenHash);
    expect(result.rotated.refreshToken).not.toBe(result.pair.refreshToken);
    // Nunca se persiste el refresh en claro.
    for (const row of result.rows) {
      expect(row.tokenHash).toMatch(/^[0-9a-f]{64}$/);
      expect(row.tokenHash).not.toBe(result.pair.refreshToken);
      expect(row.tokenHash).not.toBe(result.rotated.refreshToken);
    }
  });

  it('reusar un refresh ya rotado responde 401 (no hay doble uso)', async () => {
    const error = await withRollback(async (tx) => {
      const tokens = new TokenService(tx as never, jwt);
      const auth = new AuthService(tx as never, tokens);
      const input = registerDto();
      await auth.register(input);
      const pair = await auth.login({
        email: input.email,
        password: input.password,
        role: PublicRegisterRole.TENANT,
      });
      await auth.refresh({ refreshToken: pair.refreshToken });
      try {
        await auth.refresh({ refreshToken: pair.refreshToken });
        return null;
      } catch (caught) {
        return caught;
      }
    });

    expect(error).toBeInstanceOf(HttpException);
    expect((error as HttpException).getStatus()).toBe(401);
    expect((error as HttpException).getResponse()).toMatchObject({
      code: 'AUTH_REFRESH_INVALID',
    });
  });

  it('contraseña mala en cuenta SUSPENDED => 401 (nunca 403)', async () => {
    const error = await withRollback(async (tx) => {
      const tokens = new TokenService(tx as never, jwt);
      const auth = new AuthService(tx as never, tokens);
      const email = `auth-susp-${Date.now()}@test.local`;
      await tx.user.create({
        data: {
          email,
          fullName: 'Suspendida',
          role: 'TENANT',
          status: 'SUSPENDED',
          passwordHash: bcrypt.hashSync('clave-correcta', 4),
        },
      });
      try {
        await auth.login({ email, password: 'clave-mala', role: PublicRegisterRole.TENANT });
        return null;
      } catch (caught) {
        return caught;
      }
    });

    expect(error).toBeInstanceOf(HttpException);
    expect((error as HttpException).getStatus()).toBe(401);
    expect((error as HttpException).getResponse()).toMatchObject({
      code: 'AUTH_INVALID_CREDENTIALS',
    });
  });

  it('no deja basura: no quedan usuarios ni refresh tokens de esta prueba', async () => {
    const loginUsers = await prisma.user.count({ where: { email: { startsWith: 'auth-login-' } } });
    const suspendedUsers = await prisma.user.count({
      where: { email: { startsWith: 'auth-susp-' } },
    });
    const loginTokens = await prisma.refreshToken.count({
      where: { user: { email: { startsWith: 'auth-login-' } } },
    });
    const suspendedTokens = await prisma.refreshToken.count({
      where: { user: { email: { startsWith: 'auth-susp-' } } },
    });
    expect(loginUsers).toBe(0);
    expect(suspendedUsers).toBe(0);
    expect(loginTokens).toBe(0);
    expect(suspendedTokens).toBe(0);
  });
});
