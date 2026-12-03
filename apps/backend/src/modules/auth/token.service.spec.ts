import { UnauthorizedException } from '@nestjs/common';
import { TokenService } from './token.service';

describe('TokenService', () => {
  let service: TokenService;
  let prisma: {
    refreshToken: { create: jest.Mock; findUnique: jest.Mock; update: jest.Mock };
    user: { findUnique: jest.Mock };
  };
  let jwt: { signAsync: jest.Mock };

  beforeEach(() => {
    prisma = {
      refreshToken: { create: jest.fn(), findUnique: jest.fn(), update: jest.fn() },
      user: { findUnique: jest.fn() },
    };
    jwt = { signAsync: jest.fn().mockResolvedValue('access-firmado') };
    service = new TokenService(prisma as never, jwt as never);
  });

  it('issuePair firma el access con sub/role y guarda SOLO el hash del refresh', async () => {
    prisma.refreshToken.create.mockResolvedValue({});

    const pair = await service.issuePair({ id: '77', role: 'TENANT' });

    expect(jwt.signAsync).toHaveBeenCalledWith({ sub: '77', role: 'TENANT' });
    const created = prisma.refreshToken.create.mock.calls[0][0].data;
    expect(created.userId).toBe(BigInt(77));
    expect(created.tokenHash).toMatch(/^[0-9a-f]{64}$/);
    expect(created.familyId).toEqual(expect.any(String));
    expect(created.expiresAt.getTime()).toBeGreaterThan(Date.now());
    expect(pair).toEqual({
      accessToken: 'access-firmado',
      refreshToken: expect.any(String),
      tokenType: 'Bearer',
      expiresIn: expect.any(Number),
    });
    // El refresh en claro jamás se persiste.
    expect(created.tokenHash).not.toBe(pair.refreshToken);
    expect(Buffer.from(pair.refreshToken, 'base64url')).toHaveLength(32);
  });

  it('rotate revoca el anterior, emite otro con la MISMA familyId y devuelve el par nuevo', async () => {
    const familyId = 'familia-1';
    prisma.refreshToken.findUnique.mockResolvedValue({
      id: BigInt(5),
      userId: BigInt(77),
      familyId,
      revokedAt: null,
      expiresAt: new Date(Date.now() + 60_000),
      user: { id: BigInt(77), role: 'TENANT' },
    });
    prisma.refreshToken.update.mockResolvedValue({});
    prisma.refreshToken.create.mockResolvedValue({});

    const pair = await service.rotate('token-bruto');

    expect(prisma.refreshToken.update).toHaveBeenCalledWith({
      where: { id: BigInt(5) },
      data: { revokedAt: expect.any(Date) },
    });
    const created = prisma.refreshToken.create.mock.calls[0][0].data;
    expect(created.familyId).toBe(familyId);
    expect(jwt.signAsync).toHaveBeenCalledWith({ sub: '77', role: 'TENANT' });
    expect(pair.refreshToken).not.toBe('token-bruto');
  });

  it.each([
    ['desconocido', null],
    [
      'ya rotado (revocado)',
      {
        id: BigInt(6),
        userId: BigInt(77),
        familyId: 'f',
        revokedAt: new Date(),
        expiresAt: new Date(Date.now() + 60_000),
        user: { id: BigInt(77), role: 'TENANT' },
      },
    ],
    [
      'vencido',
      {
        id: BigInt(7),
        userId: BigInt(77),
        familyId: 'f',
        revokedAt: null,
        expiresAt: new Date(Date.now() - 1000),
        user: { id: BigInt(77), role: 'TENANT' },
      },
    ],
  ])('rotate con token %s responde 401 AUTH_REFRESH_INVALID', async (_label, stored) => {
    prisma.refreshToken.findUnique.mockResolvedValue(stored);

    await expect(service.rotate('token-bruto')).rejects.toBeInstanceOf(UnauthorizedException);
    await expect(service.rotate('token-bruto')).rejects.toMatchObject({
      response: expect.objectContaining({ code: 'AUTH_REFRESH_INVALID' }),
    });
    expect(prisma.refreshToken.update).not.toHaveBeenCalled();
  });
});
