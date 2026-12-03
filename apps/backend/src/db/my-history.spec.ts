import { ExecutionContext } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Reflector } from '@nestjs/core';
import { PrismaClient } from '@prisma/client';
import { UserRole, UserStatus } from '@arriendos/api-types';
import { JwtAuthGuard, RolesGuard } from '../modules/auth';
import { TokenService } from '../modules/auth/token.service';
import { InteractionsController } from '../modules/interactions/interactions.controller';
import { InteractionsService } from '../modules/interactions/interactions.service';

/**
 * GET /users/me/interactions sin @Roles: un LANDLORD autenticado llega al
 * handler y recibe listas vacías (el backend filtra por su propio id).
 * Integración con Postgres real y rollback.
 */

const dbUrl = process.env.DATABASE_URL;
const jwtSecret = process.env.JWT_ACCESS_SECRET;
if (!dbUrl || !jwtSecret) {
  console.warn(
    '[spec my-history] OMITIDO: faltan DATABASE_URL o JWT_ACCESS_SECRET (sourcea el .env raíz / turbo env).',
  );
}
const describeDb = dbUrl && jwtSecret ? describe : describe.skip;

jest.setTimeout(30_000);

class RollbackSignal extends Error {
  constructor(readonly value: unknown) {
    super('rollback solicitado');
  }
}

describeDb('historial del LANDLORD con Postgres (rollback)', () => {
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

  it('LANDLORD con token válido: pasa JwtAuthGuard y RolesGuard y ve listas vacías', async () => {
    const result = await (async () => {
      try {
        return await prisma.$transaction(async (tx) => {
          const user = await tx.user.create({
            data: {
              email: `history-landlord-${Math.random().toString(36).slice(2)}@test.local`,
              fullName: 'Landlord Historial',
              role: 'LANDLORD',
              passwordHash: 'x',
            },
          });
          const tokens = new TokenService(tx as never, jwt);
          const pair = await tokens.issuePair({
            id: user.id.toString(),
            role: 'LANDLORD',
            tokenVersion: user.tokenVersion,
          });

          const context = {
            switchToHttp: () => ({
              getRequest: () => ({ headers: { authorization: `Bearer ${pair.accessToken}` } }),
            }),
            getHandler: () => InteractionsController.prototype.myInteractions,
            getClass: () => InteractionsController,
          } as unknown as ExecutionContext;

          await expect(new JwtAuthGuard(jwt, tx as never).canActivate(context)).resolves.toBe(
            true,
          );
          expect(new RolesGuard(new Reflector()).canActivate(context)).toBe(true);

          const controller = new InteractionsController(new InteractionsService(tx as never));
          const payload = await controller.myInteractions({
            id: user.id.toString(),
            role: UserRole.LANDLORD,
            status: UserStatus.ACTIVE,
            verified: false,
            profileScore: null,
          });

          throw new RollbackSignal(payload);
        });
      } catch (error) {
        if (error instanceof RollbackSignal) {
          return error.value as { likes: unknown[]; interactions: unknown[] };
        }
        throw error;
      }
    })();

    expect(result.likes).toEqual([]);
    expect(result.interactions).toEqual([]);
  });
});
