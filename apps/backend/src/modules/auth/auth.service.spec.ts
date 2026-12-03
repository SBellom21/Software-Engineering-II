import { HttpException } from '@nestjs/common';
import { PublicRegisterRole } from '@arriendos/api-types';
import * as bcrypt from 'bcryptjs';
import { AuthService } from './auth.service';

const VALID = {
  role: PublicRegisterRole.TENANT,
  fullName: 'Ana Tenant',
  email: 'ana@test.local',
  birthDate: '1995-05-10',
  password: 'secreto123',
  privacyPolicyVersion: '2026-01',
};

function createPrismaMock() {
  return {
    user: { findFirst: jest.fn(), create: jest.fn() },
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

describe('AuthService.register', () => {
  let service: AuthService;
  let prisma: ReturnType<typeof createPrismaMock>;

  beforeEach(() => {
    prisma = createPrismaMock();
    service = new AuthService(prisma as never);
    prisma.user.create.mockImplementation(async ({ data }: { data: { email: string; role: string } }) => ({
      id: BigInt(77),
      email: data.email,
      role: data.role,
      passwordHash: 'no-usado',
    }));
  });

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

    await expectProblem(
      service.register(VALID),
      409,
      'BR_29_DUPLICATE_ROLE_ACCOUNT',
    );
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
