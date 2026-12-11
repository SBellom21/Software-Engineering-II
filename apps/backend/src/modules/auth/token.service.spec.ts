import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { createHash } from 'crypto';
import { TokenService } from './token.service';

describe('TokenService', () => {
  let service: TokenService;
  let prisma: {
    refreshToken: { create: jest.Mock; findUnique: jest.Mock; update: jest.Mock; updateMany: jest.Mock };
    user: { findUnique: jest.Mock };
  };
  let jwt: { signAsync: jest.Mock };

  const ACTIVE_USER_ROW = {
    id: BigInt(77),
    role: 'TENANT',
    status: 'ACTIVE',
    tokenVersion: 1,
  };

  beforeEach(() => {
    prisma = {
      refreshToken: {
        create: jest.fn(),
        findUnique: jest.fn(),
        update: jest.fn(),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      user: { findUnique: jest.fn() },
    };
    jwt = { signAsync: jest.fn().mockResolvedValue('access-firmado') };
    service = new TokenService(prisma as never, jwt as never);
  });

  it('issuePair mete tokenVersion en el access y en el refresh (prefijo "N.")', async () => {
    prisma.refreshToken.create.mockResolvedValue({});

    const pair = await service.issuePair({ id: '77', role: 'TENANT', tokenVersion: 3 });

    expect(jwt.signAsync).toHaveBeenCalledWith({ sub: '77', role: 'TENANT', tokenVersion: 3 });
    expect(pair.refreshToken.startsWith('3.')).toBe(true);
    const randomPart = pair.refreshToken.slice(pair.refreshToken.indexOf('.') + 1);
    expect(Buffer.from(randomPart, 'base64url')).toHaveLength(32);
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
  });

  it('rotate revoca el anterior, emite otro con la MISMA familyId y devuelve el par nuevo', async () => {
    const familyId = 'familia-1';
    prisma.refreshToken.findUnique.mockResolvedValue({
      id: BigInt(5),
      userId: BigInt(77),
      familyId,
      revokedAt: null,
      expiresAt: new Date(Date.now() + 60_000),
      user: ACTIVE_USER_ROW,
    });
    prisma.refreshToken.update.mockResolvedValue({});
    prisma.refreshToken.create.mockResolvedValue({});

    const pair = await service.rotate('1.token-bruto');

    expect(prisma.refreshToken.update).toHaveBeenCalledWith({
      where: { id: BigInt(5) },
      data: { revokedAt: expect.any(Date) },
    });
    const created = prisma.refreshToken.create.mock.calls[0][0].data;
    expect(created.familyId).toBe(familyId);
    expect(jwt.signAsync).toHaveBeenCalledWith({
      sub: '77',
      role: 'TENANT',
      tokenVersion: 1,
    });
    expect(pair.refreshToken.startsWith('1.')).toBe(true);
    expect(pair.refreshToken).not.toBe('1.token-bruto');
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
        user: ACTIVE_USER_ROW,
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
        user: ACTIVE_USER_ROW,
      },
    ],
    [
      'sin prefijo de tokenVersion (formato viejo)',
      {
        id: BigInt(8),
        userId: BigInt(77),
        familyId: 'f',
        revokedAt: null,
        expiresAt: new Date(Date.now() + 60_000),
        user: ACTIVE_USER_ROW,
      },
    ],
  ])('rotate con token %s responde 401 AUTH_REFRESH_INVALID', async (_label, stored) => {
    prisma.refreshToken.findUnique.mockResolvedValue(stored);
    const raw = _label.startsWith('sin prefijo') ? 'token-bruto' : '1.token-bruto';

    await expect(service.rotate(raw)).rejects.toBeInstanceOf(UnauthorizedException);
    await expect(service.rotate(raw)).rejects.toMatchObject({
      response: expect.objectContaining({ code: 'AUTH_REFRESH_INVALID' }),
    });
    expect(prisma.refreshToken.update).not.toHaveBeenCalled();
  });

  it('rotate con tokenVersion distinto de users.token_version => 401 AUTH_REFRESH_INVALID', async () => {
    prisma.refreshToken.findUnique.mockResolvedValue({
      id: BigInt(9),
      userId: BigInt(77),
      familyId: 'f',
      revokedAt: null,
      expiresAt: new Date(Date.now() + 60_000),
      user: { ...ACTIVE_USER_ROW, tokenVersion: 2 },
    });

    await expect(service.rotate('1.token-bruto')).rejects.toMatchObject({
      response: expect.objectContaining({ code: 'AUTH_REFRESH_INVALID' }),
    });
    expect(prisma.refreshToken.update).not.toHaveBeenCalled();
  });

  it.each(['SUSPENDED', 'BLOCKED'])(
    'rotate de cuenta %s => 403 BR_21_ACCOUNT_SUSPENDED',
    async (status) => {
      prisma.refreshToken.findUnique.mockResolvedValue({
        id: BigInt(10),
        userId: BigInt(77),
        familyId: 'f',
        revokedAt: null,
        expiresAt: new Date(Date.now() + 60_000),
        user: { ...ACTIVE_USER_ROW, status },
      });

      const error = await service.rotate('1.token-bruto').catch((caught: unknown) => caught);
      expect(error).toBeInstanceOf(ForbiddenException);
      expect((error as ForbiddenException).getStatus()).toBe(403);
      expect((error as ForbiddenException).getResponse()).toMatchObject({
        code: 'BR_21_ACCOUNT_SUSPENDED',
      });
      expect(prisma.refreshToken.update).not.toHaveBeenCalled();
    },
  );

  describe('revoke (logout)', () => {
    const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');

    it('revoca por hash del refresh + usuario autenticado + revokedAt null', async () => {
      await service.revoke('1.token-bruto', '77');

      expect(prisma.refreshToken.updateMany).toHaveBeenCalledTimes(1);
      expect(prisma.refreshToken.updateMany).toHaveBeenCalledWith({
        where: { tokenHash: sha256('1.token-bruto'), userId: BigInt(77), revokedAt: null },
        data: { revokedAt: expect.any(Date) },
      });
      // Opaco: nunca consulta primero, así que no puede filtrar existencia.
      expect(prisma.refreshToken.findUnique).not.toHaveBeenCalled();
      expect(prisma.refreshToken.update).not.toHaveBeenCalled();
    });

    it('token desconocido o ajeno: resuelve sin error (mismo resultado, count 0)', async () => {
      prisma.refreshToken.updateMany.mockResolvedValue({ count: 0 });

      await expect(service.revoke('token-que-no-existe', '77')).resolves.toBeUndefined();
      expect(prisma.refreshToken.updateMany).toHaveBeenCalledTimes(1);
    });

    it('es idempotente: la segunda llamada repite la misma condición sin lanzar', async () => {
      await service.revoke('1.token-bruto', '77');
      prisma.refreshToken.updateMany.mockResolvedValue({ count: 0 });
      await expect(service.revoke('1.token-bruto', '77')).resolves.toBeUndefined();

      const [first, second] = prisma.refreshToken.updateMany.mock.calls;
      expect(first[0].where).toEqual(second[0].where);
      expect(second[0].where.revokedAt).toBeNull();
    });

    it('no acepta el token de OTRO usuario (el where lleva el userId)', async () => {
      await service.revoke('1.token-bruto', '99');

      expect(prisma.refreshToken.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: expect.objectContaining({ userId: BigInt(99) }) }),
      );
    });
  });
});
