import { HttpException } from '@nestjs/common';
import { LoginSchema, PublicRegisterRole, RefreshSchema, RegisterSchema } from '@arriendos/api-types';
import { ZodValidationPipe } from '../interactions';
import { AuthController } from './auth.controller';

describe('AuthController', () => {
  let controller: AuthController;
  let service: { register: jest.Mock; login: jest.Mock; refresh: jest.Mock };

  const DTO = {
    role: PublicRegisterRole.TENANT,
    fullName: 'Ana Tenant',
    email: 'ana@test.local',
    birthDate: '1995-05-10',
    password: 'secreto123',
    privacyPolicyVersion: '2026-01',
  };

  beforeEach(() => {
    service = {
      register: jest.fn().mockResolvedValue({ id: '77', email: DTO.email, role: 'TENANT' }),
      login: jest.fn().mockResolvedValue({ accessToken: 'a', refreshToken: 'r', tokenType: 'Bearer', expiresIn: 900 }),
      refresh: jest.fn().mockResolvedValue({ accessToken: 'a2', refreshToken: 'r2', tokenType: 'Bearer', expiresIn: 900 }),
    };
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

  it('login exige email, contraseña y rol (cuentas independientes por rol)', async () => {
    const loginDto = { email: DTO.email, password: DTO.password, role: PublicRegisterRole.TENANT };

    const result = await controller.login(loginDto);

    expect(service.login).toHaveBeenCalledWith(loginDto);
    expect(result).toEqual({ accessToken: 'a', refreshToken: 'r', tokenType: 'Bearer', expiresIn: 900 });

    const pipe = new ZodValidationPipe(LoginSchema);
    expect(() => pipe.transform({ email: DTO.email, password: DTO.password })).toThrow(HttpException);
    expect(() => pipe.transform({ ...loginDto, role: 'ADMIN' })).toThrow(HttpException);
  });

  it('refresh exige el refresh token en claro', async () => {
    const result = await controller.refresh({ refreshToken: 'token-bruto' });

    expect(service.refresh).toHaveBeenCalledWith({ refreshToken: 'token-bruto' });
    expect(result.accessToken).toBe('a2');

    const pipe = new ZodValidationPipe(RefreshSchema);
    expect(() => pipe.transform({})).toThrow(HttpException);
  });
});
