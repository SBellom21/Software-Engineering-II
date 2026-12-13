import { HttpStatus } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { PublicRegisterRole } from '@arriendos/api-types';
import { DomainException } from '../../common/Exceptions/domain.exception';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuthService } from './auth.service';

describe('AuthService', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    process.env = {
      ...originalEnv,
      JWT_ACCESS_SECRET: 'a'.repeat(32),
      JWT_SELECTION_SECRET: 'b'.repeat(32),
    };
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  const makeService = (prismaMock: Partial<PrismaService>) => {
    const jwt = new JwtService({ secret: 'a'.repeat(32) });
    return new AuthService(prismaMock as PrismaService, jwt);
  };

  it('rechaza registro de menor de 18 años (BR-27)', async () => {
    const service = makeService({});
    const currentYear = new Date().getUTCFullYear();

    await expect(
      service.register({
        role: PublicRegisterRole.TENANT,
        fullName: 'Menor Prueba',
        email: 'menor@test.co',
        birthDate: `${currentYear - 17}-01-01`,
        password: 'Password123!',
        privacyPolicyVersion: 'v1',
      }),
    ).rejects.toMatchObject({
      status: HttpStatus.UNPROCESSABLE_ENTITY,
    });
  });

  it('rechaza cuenta duplicada en mismo rol o con ADMIN (BR-29)', async () => {
    const service = makeService({
      user: {
        findMany: jest.fn().mockResolvedValue([{ role: 'TENANT' }]),
      } as unknown as PrismaService['user'],
    });

    await expect(
      service.register({
        role: PublicRegisterRole.TENANT,
        fullName: 'Repetido',
        email: 'dup@test.co',
        birthDate: '1995-05-10',
        password: 'Password123!',
        privacyPolicyVersion: 'v1',
      }),
    ).rejects.toBeInstanceOf(DomainException);
  });

  it('devuelve ACCOUNT_SELECTION_REQUIRED si existen 2 cuentas activas con mismo correo', async () => {
    const bcrypt = await import('bcrypt');
    const hash = await bcrypt.hash('Secret123!', 4);

    const service = makeService({
      user: {
        findMany: jest.fn().mockResolvedValue([
          { id: 1n, role: 'TENANT', fullName: 'Ana', status: 'ACTIVE', passwordHash: hash },
          { id: 2n, role: 'LANDLORD', fullName: 'Ana', status: 'ACTIVE', passwordHash: hash },
        ]),
      } as unknown as PrismaService['user'],
    });

    const result = await service.login({ email: 'ana@test.co', password: 'Secret123!' });
    expect(result.status).toBe('ACCOUNT_SELECTION_REQUIRED');
    if (result.status === 'ACCOUNT_SELECTION_REQUIRED') {
      expect(result.accounts).toHaveLength(2);
      expect(result.expiresIn).toBe(120);
    }
  });
});
