import { ExecutionContext, ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Prisma, PrismaClient } from '@prisma/client';
import { JwtAuthGuard } from '../modules/auth/jwt-auth.guard';
import { TokenService } from '../modules/auth/token.service';
import { InteractionsController } from '../modules/interactions/interactions.controller';

/**
 * Integración de JwtAuthGuard contra Postgres real (rollback, sin basura):
 * - SUSPENDED/BLOCKED con token válido => 403 BR_21 en las 3 rutas protegidas.
 * - token_version incrementado por SQL invalida access y refresh anteriores.
 * - /auth/refresh de una cuenta suspendida => 403 BR_21.
 */

const dbUrl = process.env.DATABASE_URL;
const jwtSecret = process.env.JWT_ACCESS_SECRET;
if (!dbUrl || !jwtSecret) {
  console.warn(
    '[spec jwt-guard] OMITIDO: faltan DATABASE_URL o JWT_ACCESS_SECRET (sourcea el .env raíz / turbo env).',
  );
}
const describeDb = dbUrl && jwtSecret ? describe : describe.skip;

jest.setTimeout(30_000);

class RollbackSignal extends Error {
  constructor(readonly value: unknown) {
    super('rollback solicitado');
  }
}

type Handler = keyof Pick<
  InteractionsController,
  'swipe' | 'landlordLikes' | 'decide' | 'myInteractions'
>;

const ROUTES: { label: string; handler: Handler }[] = [
  { label: 'swipe', handler: 'swipe' },
  { label: 'bandeja', handler: 'landlordLikes' },
  { label: 'historial', handler: 'myInteractions' },
];

describeDb('JwtAuthGuard con Postgres (rollback)', () => {
  let prisma: PrismaClient;
  let jwt: JwtService;

  beforeAll(() => {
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

  const contextWith = (accessToken: string, handler: Handler) =>
    ({
      switchToHttp: () => ({
        getRequest: () => ({ headers: { authorization: `Bearer ${accessToken}` } }),
      }),
      getHandler: () => InteractionsController.prototype[handler],
      getClass: () => InteractionsController,
    }) as unknown as ExecutionContext;

  async function seedUser(
    tx: Prisma.TransactionClient,
    overrides: { status?: 'ACTIVE' | 'SUSPENDED' | 'BLOCKED'; role?: 'TENANT' | 'LANDLORD' } = {},
  ) {
    const suffix = Math.random().toString(36).slice(2);
    const user = await tx.user.create({
      data: {
        email: `jwt-guard-${suffix}@test.local`,
        fullName: 'JWT Guard Test',
        role: overrides.role ?? 'TENANT',
        status: overrides.status ?? 'ACTIVE',
        passwordHash: 'x',
      },
    });
    const tokens = new TokenService(tx as never, jwt);
    const pair = await tokens.issuePair({
      id: user.id.toString(),
      role: user.role,
      tokenVersion: user.tokenVersion,
    });
    return { user, tokens, pair };
  }

  it.each(['SUSPENDED', 'BLOCKED'] as const)(
    'cuenta %s con token válido => 403 BR_21 en swipe, bandeja e historial',
    async (status) => {
      const result = await withRollback(async (tx) => {
        const { pair } = await seedUser(tx, { status });
        const guard = new JwtAuthGuard(jwt, tx as never);
        const codes: Record<string, unknown> = {};
        for (const route of ROUTES) {
          try {
            await guard.canActivate(contextWith(pair.accessToken, route.handler));
            codes[route.label] = 'PASÓ';
          } catch (error) {
            codes[route.label] = {
              status: (error as ForbiddenException).getStatus?.(),
              response: (error as ForbiddenException).getResponse?.(),
            };
          }
        }
        return codes;
      });

      for (const route of ROUTES) {
        expect(result[route.label]).toMatchObject({
          status: 403,
          response: expect.objectContaining({ code: 'BR_21_ACCOUNT_SUSPENDED' }),
        });
      }
    },
  );

  it('token_version incrementado por SQL invalida el access y el refresh anteriores', async () => {
    const result = await withRollback(async (tx) => {
      const { user, tokens, pair } = await seedUser(tx);
      const guard = new JwtAuthGuard(jwt, tx as never);

      // El token funciona mientras no se cambie la versión.
      await expect(guard.canActivate(contextWith(pair.accessToken, 'swipe'))).resolves.toBe(true);

      await tx.$executeRaw`UPDATE users SET token_version = token_version + 1 WHERE id = ${user.id}`;

      let accessError: unknown;
      try {
        await guard.canActivate(contextWith(pair.accessToken, 'swipe'));
      } catch (error) {
        accessError = error;
      }
      let refreshError: unknown;
      try {
        await tokens.rotate(pair.refreshToken);
      } catch (error) {
        refreshError = error;
      }
      return { accessError, refreshError };
    });

    expect(result.accessError).toBeInstanceOf(UnauthorizedException);
    expect((result.accessError as UnauthorizedException).getResponse()).toMatchObject({
      code: 'AUTH_TOKEN_INVALID',
    });
    expect(result.refreshError).toBeInstanceOf(UnauthorizedException);
    expect((result.refreshError as UnauthorizedException).getResponse()).toMatchObject({
      code: 'AUTH_REFRESH_INVALID',
    });
  });

  it('refresh de una cuenta suspendida => 403 BR_21 (no rota)', async () => {
    const result = await withRollback(async (tx) => {
      const { tokens, pair } = await seedUser(tx, { status: 'SUSPENDED' });
      try {
        await tokens.rotate(pair.refreshToken);
        return null;
      } catch (error) {
        return error;
      }
    });

    expect(result).toBeInstanceOf(ForbiddenException);
    expect((result as ForbiddenException).getStatus()).toBe(403);
    expect((result as ForbiddenException).getResponse()).toMatchObject({
      code: 'BR_21_ACCOUNT_SUSPENDED',
    });
  });
});
