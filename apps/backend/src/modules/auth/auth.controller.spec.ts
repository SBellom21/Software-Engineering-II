import { HttpException } from '@nestjs/common';
import { HTTP_CODE_METADATA } from '@nestjs/common/constants';
import {
  LoginSchema,
  LogoutSchema,
  PublicRegisterRole,
  RefreshSchema,
  RegisterSchema,
} from '@arriendos/api-types';
import { ZodValidationPipe } from '../interactions';
import { AuthController } from './auth.controller';
import { JwtAuthGuard } from './jwt-auth.guard';

describe('AuthController', () => {
  let controller: AuthController;
  let service: { register: jest.Mock; login: jest.Mock; refresh: jest.Mock; logout: jest.Mock };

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
      logout: jest.fn().mockResolvedValue(undefined),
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

  it('logout exige JwtAuthGuard (a nivel de método, login/register/refresh son públicos) y responde 204', async () => {
    const guards: unknown[] =
      Reflect.getMetadata('__guards__', AuthController.prototype.logout) ?? [];
    expect(guards).toEqual(expect.arrayContaining([JwtAuthGuard]));
    expect(Reflect.getMetadata(HTTP_CODE_METADATA, AuthController.prototype.logout)).toBe(204);
    expect(Reflect.getMetadata(HTTP_CODE_METADATA, AuthController.prototype.login)).toBeUndefined();

    const tenant = { id: '77', role: 'TENANT', status: 'ACTIVE', verified: false, profileScore: null };
    const result = await controller.logout(tenant as never, { refreshToken: 'token-bruto' });

    expect(service.logout).toHaveBeenCalledWith({ refreshToken: 'token-bruto' }, '77');
    expect(result).toBeUndefined();
  });

  it('logout devuelve la MISMA respuesta 204 haya existido el token o no', async () => {
    const tenant = { id: '77', role: 'TENANT', status: 'ACTIVE', verified: false, profileScore: null };

    const unknown = await controller.logout(tenant as never, { refreshToken: 'desconocido-000' });
    service.logout.mockResolvedValue(undefined);
    const repeated = await controller.logout(tenant as never, { refreshToken: 'desconocido-000' });

    expect(unknown).toBeUndefined();
    expect(repeated).toBeUndefined();
  });

  it('el pipe Zod de logout rechaza el body sin refreshToken', () => {
    const pipe = new ZodValidationPipe(LogoutSchema);

    expect(() => pipe.transform({})).toThrow(HttpException);
    expect(() => pipe.transform({ refreshToken: 'corto' })).toThrow(HttpException);
    expect(() => pipe.transform({ refreshToken: 'token-bruto' })).not.toThrow();
  });
});
