import { HttpException } from '@nestjs/common';
import { PublicRegisterRole } from '@arriendos/api-types';
import * as bcrypt from 'bcryptjs';
import { AuthService } from './auth.service';

// bcryptjs v3 exporta propiedades no configurables: se mockea el módulo entero
// envolviendo la implementación real (la comparación sigue siendo la de bcrypt).
jest.mock('bcryptjs', () => {
  const actual = jest.requireActual<typeof import('bcryptjs')>('bcryptjs');
  return { ...actual, compare: jest.fn(actual.compare) };
});

const compareMock = bcrypt.compare as unknown as jest.Mock;

const VALID = {
  role: PublicRegisterRole.TENANT,
  fullName: 'Ana Tenant',
  email: 'ana@test.local',
  birthDate: '1995-05-10',
  password: 'secreto123',
  privacyPolicyVersion: '2026-01',
};

const LOGIN = { email: 'ana@test.local', password: 'secreto123', role: PublicRegisterRole.TENANT };

function createPrismaMock() {
  return {
    user: { findFirst: jest.fn(), create: jest.fn() },
  };
}

function createTokensMock() {
  return {
    issuePair: jest.fn().mockResolvedValue({
      accessToken: 'access-falso',
      refreshToken: 'refresh-falso',
      tokenType: 'Bearer' as const,
      expiresIn: 900,
    }),
    rotate: jest.fn(),
    revoke: jest.fn().mockResolvedValue(undefined),
  };
}

async function expectProblem(promise: Promise<unknown>, status: number, code: string) {
  try {
    await promise;
    fail('esperaba una HttpException');
  } catch (error) {
    expect(error).toBeInstanceOf(HttpException);
    const httpError = error as HttpException;
    expect(httpError.getStatus()).toBe(status);
    expect((httpError.getResponse() as { code: string }).code).toBe(code);
  }
}

async function problemOf(promise: Promise<unknown>): Promise<HttpException> {
  try {
    await promise;
    fail('esperaba una HttpException');
    throw new Error('unreachable');
  } catch (error) {
    return error as HttpException;
  }
}

describe('AuthService', () => {
  let service: AuthService;
  let prisma: ReturnType<typeof createPrismaMock>;
  let tokens: ReturnType<typeof createTokensMock>;

  beforeEach(() => {
    prisma = createPrismaMock();
    tokens = createTokensMock();
    service = new AuthService(prisma as never, tokens as never);
    compareMock.mockClear();
    prisma.user.create.mockImplementation(async ({ data }: { data: { email: string; role: string } }) => ({
      id: BigInt(77),
      email: data.email,
      role: data.role,
      passwordHash: 'no-usado',
    }));
  });

  describe('register', () => {
    it('crea la cuenta con bcrypt factor 12 y devuelve el id como string', async () => {
      prisma.user.findFirst.mockResolvedValue(null);

      const result = await service.register(VALID);

      const created = prisma.user.create.mock.calls[0][0] as {
        data: { passwordHash: string; privacyPolicyVersion: string; role: string };
      };
      expect(created.data.role).toBe('TENANT');
      expect(created.data.privacyPolicyVersion).toBe('2026-01');
      expect(created.data.passwordHash).toMatch(/^\$2b\$12\$/);
      expect(bcrypt.getRounds(created.data.passwordHash)).toBe(12);
      expect(bcrypt.compareSync('secreto123', created.data.passwordHash)).toBe(true);
      expect(result).toEqual({ id: '77', email: VALID.email, role: 'TENANT' });
    });

    it('rechaza email ya registrado con el mismo rol (BR-29) con 409', async () => {
      prisma.user.findFirst.mockResolvedValue({ id: BigInt(9) });

      await expectProblem(service.register(VALID), 409, 'BR_29_DUPLICATE_ROLE_ACCOUNT');
      expect(prisma.user.create).not.toHaveBeenCalled();
    });

    it('rechaza menores de edad (BR-27) con 400', async () => {
      await expectProblem(
        service.register({ ...VALID, birthDate: '2015-01-01' }),
        400,
        'BR_27_UNDERAGE_USER',
      );
      expect(prisma.user.findFirst).not.toHaveBeenCalled();
    });

    it('rechaza rol ADMIN aunque llegue al servicio (no se registra por API)', async () => {
      await expectProblem(
        service.register({ ...VALID, role: 'ADMIN' as never }),
        400,
        'VALIDATION_ERROR',
      );
      expect(prisma.user.create).not.toHaveBeenCalled();
    });

    it('mapea la carrera del índice único (email, rol) al mismo 409', async () => {
      prisma.user.findFirst.mockResolvedValue(null);
      prisma.user.create.mockRejectedValue({ code: 'P2002' });

      await expectProblem(service.register(VALID), 409, 'BR_29_DUPLICATE_ROLE_ACCOUNT');
    });
  });

  describe('login', () => {
    const ACTIVE_USER = {
      id: BigInt(77),
      email: 'ana@test.local',
      role: 'TENANT',
      status: 'ACTIVE',
      tokenVersion: 1,
      passwordHash: bcrypt.hashSync('secreto123', 4),
    };

    it('email inexistente y contraseña incorrecta devuelven el MISMO 401', async () => {
      prisma.user.findFirst.mockResolvedValueOnce(null);
      const unknown = await problemOf(service.login(LOGIN));

      prisma.user.findFirst.mockResolvedValueOnce(ACTIVE_USER);
      const badPassword = await problemOf(service.login({ ...LOGIN, password: 'otra-clave' }));

      expect(unknown.getStatus()).toBe(401);
      expect(badPassword.getStatus()).toBe(401);
      expect(unknown.getResponse()).toEqual(badPassword.getResponse());
      expect(unknown.getResponse()).toMatchObject({ code: 'AUTH_INVALID_CREDENTIALS' });
    });

    it('si el email no existe compara contra un hash falso (no delata por timing)', async () => {
      prisma.user.findFirst.mockResolvedValue(null);

      await expectProblem(service.login(LOGIN), 401, 'AUTH_INVALID_CREDENTIALS');

      expect(compareMock).toHaveBeenCalledTimes(1);
      const [password, hash] = compareMock.mock.calls[0];
      expect(password).toBe('secreto123');
      expect(String(hash)).toMatch(/^\$2b\$12\$/);
      expect(hash).not.toBe(ACTIVE_USER.passwordHash);
    });

    it('contraseña mala en cuenta SUSPENDED => 401, no 403', async () => {
      prisma.user.findFirst.mockResolvedValue({ ...ACTIVE_USER, status: 'SUSPENDED' });

      await expectProblem(
        service.login({ ...LOGIN, password: 'clave-mala' }),
        401,
        'AUTH_INVALID_CREDENTIALS',
      );
    });

    it('contraseña correcta en cuenta SUSPENDED => 403 BR_21', async () => {
      prisma.user.findFirst.mockResolvedValue({ ...ACTIVE_USER, status: 'SUSPENDED' });

      await expectProblem(service.login(LOGIN), 403, 'BR_21_ACCOUNT_SUSPENDED');
      expect(tokens.issuePair).not.toHaveBeenCalled();
    });

    it('contraseña correcta en cuenta BLOCKED => 403 BR_21', async () => {
      prisma.user.findFirst.mockResolvedValue({ ...ACTIVE_USER, status: 'BLOCKED' });

      await expectProblem(service.login(LOGIN), 403, 'BR_21_ACCOUNT_SUSPENDED');
    });

    it('login válido entrega el par de tokens del rol elegido', async () => {
      prisma.user.findFirst.mockResolvedValue(ACTIVE_USER);

      const result = await service.login(LOGIN);

      expect(tokens.issuePair).toHaveBeenCalledWith({ id: '77', role: 'TENANT', tokenVersion: 1 });
      expect(result).toEqual({
        accessToken: 'access-falso',
        refreshToken: 'refresh-falso',
        tokenType: 'Bearer',
        expiresIn: 900,
      });
    });
  });

  describe('refresh', () => {
    it('delega la rotación al TokenService', async () => {
      tokens.rotate.mockResolvedValue({ accessToken: 'a2', refreshToken: 'r2', tokenType: 'Bearer', expiresIn: 900 });

      const result = await service.refresh({ refreshToken: 'valor-bruto' });

      expect(tokens.rotate).toHaveBeenCalledWith('valor-bruto');
      expect(result.accessToken).toBe('a2');
    });
  });

  describe('logout', () => {
    it('delega la revocación al TokenService con el refresh y el usuario autenticado', async () => {
      await service.logout({ refreshToken: 'valor-bruto' }, '77');

      expect(tokens.revoke).toHaveBeenCalledWith('valor-bruto', '77');
    });

    it('no lanza ni cambia de respuesta si el token no existía (idempotente)', async () => {
      tokens.revoke.mockResolvedValue(undefined);

      await expect(service.logout({ refreshToken: 'desconocido' }, '77')).resolves.toBeUndefined();
      await expect(service.logout({ refreshToken: 'desconocido' }, '77')).resolves.toBeUndefined();
      expect(tokens.revoke).toHaveBeenCalledTimes(2);
    });
  });
});
