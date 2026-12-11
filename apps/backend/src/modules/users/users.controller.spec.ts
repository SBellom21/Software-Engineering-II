import { UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { JwtAuthGuard } from '../auth';
import { UsersController } from './users.controller';

describe('UsersController', () => {
  let controller: UsersController;
  let prisma: { user: { findUnique: jest.Mock } };

  const authUser = {
    id: '77',
    role: 'TENANT',
    status: 'ACTIVE',
    verified: false,
    profileScore: null,
  };

  const ROW = {
    id: BigInt(77),
    email: 'ana@test.local',
    fullName: 'Ana Tenant',
    role: 'TENANT',
    status: 'ACTIVE',
    verified: true,
    profileScore: 82,
  };

  const SELECT = {
    id: true,
    email: true,
    fullName: true,
    role: true,
    status: true,
    verified: true,
    profileScore: true,
  };

  beforeEach(() => {
    prisma = { user: { findUnique: jest.fn().mockResolvedValue(ROW) } };
    controller = new UsersController(prisma as never);
  });

  it('devuelve los datos del usuario autenticado con el id como string', async () => {
    const me = await controller.me(authUser as never);

    expect(me).toEqual({
      id: '77',
      email: 'ana@test.local',
      fullName: 'Ana Tenant',
      role: 'TENANT',
      status: 'ACTIVE',
      verified: true,
      profileScore: 82,
    });
    expect(prisma.user.findUnique).toHaveBeenCalledWith({
      where: { id: BigInt(77) },
      select: SELECT,
    });
  });

  it('devuelve profileScore null cuando el inquilino aún no responde el cuestionario', async () => {
    prisma.user.findUnique.mockResolvedValue({ ...ROW, profileScore: null });

    await expect(controller.me(authUser as never)).resolves.toMatchObject({ profileScore: null });
  });

  it('no expone campos sensibles: ni en la respuesta ni en el select', async () => {
    const me = await controller.me(authUser as never);

    expect(Object.keys(me).sort()).toEqual(
      ['email', 'fullName', 'id', 'profileScore', 'role', 'status', 'verified'].sort(),
    );
    expect(JSON.stringify(me)).not.toMatch(/passwordHash|tokenVersion|mfaSecretEnc|googleId/);

    const select = prisma.user.findUnique.mock.calls[0][0].select as Record<string, boolean>;
    expect(Object.keys(select).sort()).toEqual(Object.keys(SELECT).sort());
    expect(select.passwordHash).toBeUndefined();
    expect(select.tokenVersion).toBeUndefined();
    expect(select.mfaSecretEnc).toBeUndefined();
  });

  it('401 AUTH_TOKEN_MISSING sin token (JwtAuthGuard real)', async () => {
    const guard = new JwtAuthGuard(new JwtService() as never, prisma as never);
    const context = {
      switchToHttp: () => ({ getRequest: () => ({ headers: {} as Record<string, string | undefined> }) }),
      getHandler: () => UsersController.prototype.me,
      getClass: () => UsersController,
    } as never;

    await expect(guard.canActivate(context)).rejects.toMatchObject({
      response: expect.objectContaining({ code: 'AUTH_TOKEN_MISSING' }),
    });
    expect(prisma.user.findUnique).not.toHaveBeenCalled();
  });

  it('401 AUTH_TOKEN_INVALID si el usuario ya no existe', async () => {
    prisma.user.findUnique.mockResolvedValue(null);

    await expect(controller.me(authUser as never)).rejects.toBeInstanceOf(UnauthorizedException);
    await expect(controller.me(authUser as never)).rejects.toMatchObject({
      response: expect.objectContaining({ code: 'AUTH_TOKEN_INVALID' }),
    });
  });
});
