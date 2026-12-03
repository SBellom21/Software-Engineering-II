import { ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { UserRole, UserStatus } from '@arriendos/api-types';
import { JwtAuthGuard } from './jwt-auth.guard';

describe('JwtAuthGuard', () => {
  let guard: JwtAuthGuard;
  let jwt: { verifyAsync: jest.Mock };
  let prisma: { user: { findUnique: jest.Mock } };

  const contextFor = (headers: Record<string, string | undefined>) => {
    const request = { headers, user: undefined as unknown };
    const context = {
      switchToHttp: () => ({ getRequest: () => request }),
      getHandler: () => ({}),
      getClass: () => ({}),
    } as unknown as ExecutionContext;
    return { context, request: request as { user?: unknown } };
  };

  const DB_USER = {
    id: BigInt(77),
    role: UserRole.TENANT,
    status: UserStatus.ACTIVE,
    verified: true,
    profileScore: 81.5,
  };

  beforeEach(() => {
    jwt = { verifyAsync: jest.fn() };
    prisma = { user: { findUnique: jest.fn() } };
    guard = new JwtAuthGuard(jwt as never, prisma as never);
  });

  it('sin Authorization responde 401 AUTH_TOKEN_MISSING', async () => {
    const { context } = contextFor({});

    await expect(guard.canActivate(context)).rejects.toMatchObject({
      response: expect.objectContaining({ code: 'AUTH_TOKEN_MISSING' }),
    });
    expect(jwt.verifyAsync).not.toHaveBeenCalled();
  });

  it('esquema distinto de Bearer responde 401 AUTH_TOKEN_MISSING', async () => {
    const { context } = contextFor({ authorization: 'Basic abc123' });

    await expect(guard.canActivate(context)).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('token inválido o vencido responde 401 AUTH_TOKEN_INVALID', async () => {
    jwt.verifyAsync.mockRejectedValue(new Error('jwt expired'));
    const { context } = contextFor({ authorization: 'Bearer token-malo' });

    await expect(guard.canActivate(context)).rejects.toMatchObject({
      response: expect.objectContaining({ code: 'AUTH_TOKEN_INVALID' }),
    });
    expect(prisma.user.findUnique).not.toHaveBeenCalled();
  });

  it('sub no numérico responde 401 AUTH_TOKEN_INVALID', async () => {
    jwt.verifyAsync.mockResolvedValue({ sub: 'no-numerico' });
    const { context } = contextFor({ authorization: 'Bearer token-ok' });

    await expect(guard.canActivate(context)).rejects.toMatchObject({
      response: expect.objectContaining({ code: 'AUTH_TOKEN_INVALID' }),
    });
  });

  it('usuario inexistente responde 401 (no filtra si el token era bueno)', async () => {
    jwt.verifyAsync.mockResolvedValue({ sub: '999' });
    prisma.user.findUnique.mockResolvedValue(null);
    const { context } = contextFor({ authorization: 'Bearer token-ok' });

    await expect(guard.canActivate(context)).rejects.toMatchObject({
      response: expect.objectContaining({ code: 'AUTH_TOKEN_INVALID' }),
    });
    expect(prisma.user.findUnique).toHaveBeenCalledWith({ where: { id: BigInt(999) } });
  });

  it('token válido deja el contrato AuthUser en la request (para @CurrentUser)', async () => {
    jwt.verifyAsync.mockResolvedValue({ sub: '77' });
    prisma.user.findUnique.mockResolvedValue(DB_USER);
    const { context, request } = contextFor({ authorization: 'Bearer token-ok' });

    await expect(guard.canActivate(context)).resolves.toBe(true);

    expect(request.user).toEqual({
      id: '77',
      role: UserRole.TENANT,
      status: UserStatus.ACTIVE,
      verified: true,
      profileScore: 81.5,
    });
  });
});
