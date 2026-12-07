import { HttpException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { TenantSurveyDto, TenantSurveySchema, UserRole } from '@arriendos/api-types';
import { JwtAuthGuard, ROLES_KEY, RolesGuard } from '../auth';
import { ZodValidationPipe } from '../interactions';
import { TenantSurveyController } from './tenant-survey.controller';

describe('TenantSurveyController', () => {
  let controller: TenantSurveyController;
  let service: { submit: jest.Mock };
  const reflector = new Reflector();
  const rolesGuard = new RolesGuard(reflector);

  const tenant = { id: '9', role: UserRole.TENANT, status: 'ACTIVE' as const, verified: false, profileScore: null };
  const landlord = { id: '10', role: UserRole.LANDLORD, status: 'ACTIVE' as const, verified: false, profileScore: 60 };
  const admin = { id: '1', role: UserRole.ADMIN, status: 'ACTIVE' as const, verified: true, profileScore: null };

  const answers: TenantSurveyDto = {
    monthlyIncome: 3_000_000,
    targetRent: 1_000_000,
    incomeStability: 'INDEFINITE_CONTRACT',
    employmentMonths: 30,
    guarantor: 'PROPERTY_OR_POLICY',
    rentalHistory: 'TWO_OR_MORE_VERIFIED',
  };

  const contextFor = (handler: (...args: never[]) => unknown, user?: unknown) =>
    ({
      getHandler: () => handler,
      getClass: () => TenantSurveyController,
      switchToHttp: () => ({ getRequest: () => ({ user }) }),
    }) as never;

  const runRoles = (user?: unknown) =>
    rolesGuard.canActivate(
      contextFor(TenantSurveyController.prototype.submit as (...args: never[]) => unknown, user),
    );

  beforeEach(() => {
    service = { submit: jest.fn().mockResolvedValue({ score: 100 }) };
    controller = new TenantSurveyController(service as never);
  });

  it('usa JwtAuthGuard y RolesGuard', () => {
    const guards: unknown[] = Reflect.getMetadata('__guards__', TenantSurveyController) ?? [];
    expect(guards).toEqual(expect.arrayContaining([JwtAuthGuard, RolesGuard]));
  });

  it('@Roles declara TENANT en submit', () => {
    expect(reflector.get(ROLES_KEY, TenantSurveyController.prototype.submit)).toEqual([
      UserRole.TENANT,
    ]);
  });

  it('un TENANT pasa el RolesGuard', () => {
    expect(runRoles(tenant)).toBe(true);
  });

  it('LANDLORD y ADMIN reciben 403 AUTH_ROLE_FORBIDDEN', () => {
    for (const user of [landlord, admin]) {
      try {
        runRoles(user);
        throw new Error('esperaba 403');
      } catch (error) {
        expect((error as HttpException).getStatus()).toBe(403);
        expect((error as HttpException).getResponse()).toMatchObject({
          code: 'AUTH_ROLE_FORBIDDEN',
        });
      }
    }
    expect(service.submit).not.toHaveBeenCalled();
  });

  it('sin token, JwtAuthGuard responde 401 AUTH_TOKEN_MISSING', async () => {
    const jwt = { verifyAsync: jest.fn() };
    const prisma = { user: { findUnique: jest.fn() } };
    const guard = new JwtAuthGuard(jwt as never, prisma as never);
    const request = { headers: {} as Record<string, string | undefined>, user: undefined };
    const context = {
      switchToHttp: () => ({ getRequest: () => request }),
      getHandler: () => ({}),
      getClass: () => ({}),
    } as never;

    await expect(guard.canActivate(context)).rejects.toMatchObject({
      response: expect.objectContaining({ code: 'AUTH_TOKEN_MISSING' }),
    });
    expect(jwt.verifyAsync).not.toHaveBeenCalled();
    expect(service.submit).not.toHaveBeenCalled();
  });

  it('pasa el id autenticado y el cuestionario al servicio', async () => {
    await controller.submit(tenant as never, answers);

    expect(service.submit).toHaveBeenCalledWith('9', answers);
  });

  it('datos inválidos responden 400 VALIDATION_ERROR y no escriben nada', () => {
    const pipe = new ZodValidationPipe(TenantSurveySchema);
    const invalid: unknown[] = [
      { ...answers, monthlyIncome: -1 },
      { ...answers, targetRent: 0 },
      { ...answers, employmentMonths: -1 },
      { ...answers, incomeStability: 'NOPE' },
      { ...answers, guarantor: 'SOMETHING' },
      { ...answers, rentalHistory: 'FIRST' },
      { ...answers, monthlyIncome: Number.NaN },
    ];

    for (const body of invalid) {
      try {
        pipe.transform(body);
        throw new Error('esperaba 400');
      } catch (error) {
        expect(error).toBeInstanceOf(HttpException);
        expect((error as HttpException).getStatus()).toBe(400);
        expect((error as HttpException).getResponse()).toMatchObject({
          code: 'VALIDATION_ERROR',
        });
      }
    }
    expect(service.submit).not.toHaveBeenCalled();
  });
});
