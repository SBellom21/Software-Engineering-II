import { ExecutionContext } from '@nestjs/common';
import { Prisma, PrismaClient } from '@prisma/client';
import { JwtService } from '@nestjs/jwt';
import { JwtAuthGuard } from '../modules/auth/jwt-auth.guard';
import { TokenService } from '../modules/auth/token.service';
import type { AuthUser } from '../modules/interactions';
import { UsersController } from '../modules/users/users.controller';

/**
 * Integración de GET /users/me contra Postgres real.
 * - Se OMITE con mensaje visible si falta DATABASE_URL.
 * - Todo lo que inserta vive en una transacción con ROLLBACK (sin basura).
 */

const dbUrl = process.env.DATABASE_URL;
if (!dbUrl) {
  console.warn(
    '[spec users-me] OMITIDO: falta DATABASE_URL (sourcea el .env raíz del repo antes de correr los tests).',
  );
}
const jwtSecret = process.env.JWT_ACCESS_SECRET;
if (dbUrl && !jwtSecret) {
  console.warn(
    '[spec users-me] OMITIDO: falta JWT_ACCESS_SECRET (turbo lo reenvía vía turbo.json "env").',
  );
}
const describeDb = dbUrl && jwtSecret ? describe : describe.skip;

jest.setTimeout(30_000);

class RollbackSignal extends Error {
  constructor(readonly value: unknown) {
    super('rollback solicitado');
  }
}

describeDb('GET /users/me con Postgres (rollback)', () => {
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

  async function seedUser(tx: Prisma.TransactionClient, profileScore: number | null) {
    const suffix = Math.random().toString(36).slice(2);
    const user = await tx.user.create({
      data: {
        email: `users-me-${suffix}@test.local`,
        fullName: 'Perfil Integracion',
        role: 'TENANT',
        passwordHash: 'x',
        profileScore,
      },
    });
    const tokens = new TokenService(tx as never, jwt);
    const pair = await tokens.issuePair({
      id: user.id.toString(),
      role: user.role,
      tokenVersion: user.tokenVersion,
    });
    return { user, pair };
  }

  const contextFor = (request: { headers: Record<string, string | undefined>; user?: AuthUser }) =>
    ({
      switchToHttp: () => ({ getRequest: () => request }),
      getHandler: () => UsersController.prototype.me,
      getClass: () => UsersController,
    }) as unknown as ExecutionContext;

  /** Guard real + controller contra la DB de la transacción. */
  async function callMe(tx: Prisma.TransactionClient, accessToken: string | null) {
    const request: { headers: Record<string, string | undefined>; user?: AuthUser } = {
      headers: accessToken ? { authorization: `Bearer ${accessToken}` } : {},
    };
    const guard = new JwtAuthGuard(jwt, tx as never);
    await guard.canActivate(contextFor(request));
    const controller = new UsersController(tx as never);
    return controller.me(request.user as AuthUser);
  }

  it('devuelve el perfil del usuario autenticado con profileScore real', async () => {
    const result = await withRollback(async (tx) => {
      const { user, pair } = await seedUser(tx, 82);
      return { expectedId: user.id, me: await callMe(tx, pair.accessToken) };
    });

    expect(result.me).toEqual({
      id: result.expectedId.toString(),
      email: expect.stringContaining('users-me-'),
      fullName: 'Perfil Integracion',
      role: 'TENANT',
      status: 'ACTIVE',
      verified: false,
      profileScore: 82,
    });
    expect(JSON.stringify(result.me)).not.toMatch(/passwordHash|tokenVersion|mfaSecretEnc/);
  });

  it('profileScore null cuando el inquilino aún no responde el cuestionario (BR-19)', async () => {
    const me = await withRollback(async (tx) => {
      const { pair } = await seedUser(tx, null);
      return callMe(tx, pair.accessToken);
    });

    expect(me.profileScore).toBeNull();
  });

  it('401 sin token (el guard ni siquiera consulta la DB)', async () => {
    const error = await withRollback(async (tx) => {
      const request: { headers: Record<string, string | undefined>; user?: AuthUser } = {
        headers: {},
      };
      const guard = new JwtAuthGuard(jwt, tx as never);
      try {
        await guard.canActivate(contextFor(request));
        return null;
      } catch (caught) {
        return caught;
      }
    });

    expect(error).not.toBeNull();
    expect((error as { getResponse: () => unknown }).getResponse()).toMatchObject({
      code: 'AUTH_TOKEN_MISSING',
    });
  });

  it('no deja basura: no quedan usuarios ni refresh tokens de esta prueba', async () => {
    const users = await prisma.user.count({ where: { email: { startsWith: 'users-me-' } } });
    const tokens = await prisma.refreshToken.count({
      where: { user: { email: { startsWith: 'users-me-' } } },
    });
    expect(users).toBe(0);
    expect(tokens).toBe(0);
  });
});
