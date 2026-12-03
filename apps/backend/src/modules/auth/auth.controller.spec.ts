import { HttpException } from '@nestjs/common';
import { PublicRegisterRole, RegisterSchema } from '@arriendos/api-types';
import { ZodValidationPipe } from '../interactions';
import { AuthController } from './auth.controller';

describe('AuthController', () => {
  let controller: AuthController;
  let service: { register: jest.Mock };

  const DTO = {
    role: PublicRegisterRole.TENANT,
    fullName: 'Ana Tenant',
    email: 'ana@test.local',
    birthDate: '1995-05-10',
    password: 'secreto123',
    privacyPolicyVersion: '2026-01',
  };

  beforeEach(() => {
    service = { register: jest.fn().mockResolvedValue({ id: '77', email: DTO.email, role: 'TENANT' }) };
    controller = new AuthController(service as never);
  });

  it('el rol se elige antes de pedir credenciales: el DTO lo lleva (BR-02)', async () => {
    const result = await controller.register(DTO);

    expect(service.register).toHaveBeenCalledWith(DTO);
    expect(result).toEqual({ id: '77', email: DTO.email, role: 'TENANT' });
  });

  it('el pipe Zod rechaza rol ADMIN (no se registra por API)', () => {
    const pipe = new ZodValidationPipe(RegisterSchema);

    expect(() => pipe.transform({ ...DTO, role: 'ADMIN' })).toThrow(HttpException);
    expect(() => pipe.transform({ ...DTO, password: 'corto' })).toThrow(HttpException);
    expect(() => pipe.transform(DTO)).not.toThrow();
  });
});
