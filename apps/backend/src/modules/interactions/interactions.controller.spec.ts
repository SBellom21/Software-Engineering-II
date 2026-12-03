import { HttpException, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import {
  DecisionSchema,
  IdParamSchema,
  SwipeSchema,
  UserRole,
  UserStatus,
} from '@arriendos/api-types';
import { JwtAuthGuard, ROLES_KEY, RolesGuard } from '../auth';
import { XUserIdGuard } from './auth/x-user-id.guard';
import { ZodValidationPipe } from './zod-validation.pipe';
import { InteractionsController } from './interactions.controller';

describe('InteractionsController', () => {
  let controller: InteractionsController;
  let service: {
    swipe: jest.Mock;
    decide: jest.Mock;
    landlordInbox: jest.Mock;
    myHistory: jest.Mock;
  };

  const user = { id: '20', role: 'TENANT', status: 'ACTIVE', verified: false, profileScore: 80 };

  beforeEach(() => {
    service = {
      swipe: jest.fn().mockResolvedValue({ direction: 'RIGHT', likeId: '1', status: 'PENDING' }),
      decide: jest.fn().mockResolvedValue({ likeId: '7', status: 'ACCEPTED' }),
      landlordInbox: jest.fn().mockResolvedValue({ propertyId: '100', likes: [] }),
      myHistory: jest.fn().mockResolvedValue({ likes: [], interactions: [] }),
    };
    controller = new InteractionsController(service as any);
  });

  it('swipe usa el id del usuario autenticado como tenant (no el de la URL)', async () => {
    await controller.swipe(user as any, '100', { direction: 'RIGHT', rulesConfirmed: true });
    expect(service.swipe).toHaveBeenCalledWith({
      tenantId: '20',
      propertyId: '100',
      direction: 'RIGHT',
      rulesConfirmed: true,
    });
  });

  it('la bandeja usa el id del usuario autenticado como landlord', async () => {
    await controller.landlordLikes(user as any, '100');
    expect(service.landlordInbox).toHaveBeenCalledWith('20', '100');
  });

  it('mapea ACCEPT -> ACCEPTED en la decisión', async () => {
    await controller.decide(user as any, '7', { decision: 'ACCEPT' });
    expect(service.decide).toHaveBeenCalledWith({
      landlordId: '20',
      likeId: '7',
      decision: 'ACCEPTED',
    });
  });

  it('mapea REJECT -> REJECTED en la decisión', async () => {
    await controller.decide(user as any, '7', { decision: 'REJECT' });
    expect(service.decide).toHaveBeenCalledWith({
      landlordId: '20',
      likeId: '7',
      decision: 'REJECTED',
    });
  });

  it('el historial usa el id del usuario autenticado', async () => {
    await controller.myInteractions(user as any);
    expect(service.myHistory).toHaveBeenCalledWith('20');
  });

  it('un LANDLORD recibe el historial con listas vacías (200, sin @Roles)', async () => {
    service.myHistory.mockResolvedValue({ likes: [], interactions: [] });
    const landlord = {
      id: '30',
      role: UserRole.LANDLORD,
      status: UserStatus.ACTIVE,
      verified: true,
      profileScore: null,
    };

    const result = await controller.myInteractions(landlord);

    expect(result).toEqual({ likes: [], interactions: [] });
    expect(service.myHistory).toHaveBeenCalledWith('30');
  });
});

describe('ZodValidationPipe', () => {
  it('aplica el default de rulesConfirmed cuando falta', () => {
    const pipe = new ZodValidationPipe(SwipeSchema);
    expect(pipe.transform({ direction: 'LEFT' })).toEqual({ direction: 'LEFT', rulesConfirmed: false });
  });

  it('rechaza un direction inválido con 400 VALIDATION_ERROR', () => {
    const pipe = new ZodValidationPipe(SwipeSchema);
    try {
      pipe.transform({ direction: 'UP' });
      fail('esperaba HttpException');
    } catch (error) {
      expect(error).toBeInstanceOf(HttpException);
      expect((error as HttpException).getStatus()).toBe(400);
      expect(((error as HttpException).getResponse() as { code: string }).code).toBe('VALIDATION_ERROR');
    }
  });

  it('rechaza un decision inválido', () => {
    const pipe = new ZodValidationPipe(DecisionSchema);
    expect(() => pipe.transform({ decision: 'MAYBE' })).toThrow(HttpException);
  });

  it('valida que el id sea numérico (BigInt nunca como Number)', () => {
    const pipe = new ZodValidationPipe(IdParamSchema);
    expect(pipe.transform('123')).toBe('123');
    expect(() => pipe.transform('abc')).toThrow(HttpException);
  });
});

describe('XUserIdGuard (auth temporal)', () => {
  const makeContext = (headers: Record<string, string>) =>
    ({
      switchToHttp: () => ({ getRequest: () => ({ headers }) }),
    }) as any;

  let guard: XUserIdGuard;
  let prisma: any;
  const originalEnv = process.env.NODE_ENV;

  beforeEach(() => {
    prisma = {
      user: {
        findUnique: jest.fn().mockResolvedValue({
          id: BigInt(20),
          role: 'TENANT',
          status: 'ACTIVE',
          verified: false,
          profileScore: 80,
        }),
      },
    };
    guard = new XUserIdGuard(prisma);
    process.env.NODE_ENV = 'test';
  });

  afterAll(() => {
    process.env.NODE_ENV = originalEnv;
  });

  it('carga el usuario desde el header x-user-id y lo deja en la request', async () => {
    const request: any = { headers: { 'x-user-id': '20' } };
    const context = {
      switchToHttp: () => ({ getRequest: () => request }),
    } as any;

    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(request.user).toMatchObject({ id: '20', role: 'TENANT' });
    expect(prisma.user.findUnique).toHaveBeenCalledWith({ where: { id: BigInt(20) } });
  });

  it('rechaza sin header o con header no numérico', async () => {
    await expect(guard.canActivate(makeContext({}))).rejects.toBeInstanceOf(UnauthorizedException);
    await expect(
      guard.canActivate(makeContext({ 'x-user-id': 'abc' })),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('rechaza un usuario inexistente', async () => {
    prisma.user.findUnique.mockResolvedValue(null);
    await expect(
      guard.canActivate(makeContext({ 'x-user-id': '999' })),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('NO se activa en producción (auth temporal fuera de servicio)', async () => {
    process.env.NODE_ENV = 'production';
    await expect(
      guard.canActivate(makeContext({ 'x-user-id': '20' })),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(prisma.user.findUnique).not.toHaveBeenCalled();
  });
});

describe('JwtAuthGuard + @Roles en los endpoints de interactions', () => {
  const reflector = new Reflector();
  const rolesGuard = new RolesGuard(reflector);

  const TENANT: AuthUserLike = {
    id: '20',
    role: UserRole.TENANT,
    status: 'ACTIVE',
    verified: false,
    profileScore: 80,
  };
  const LANDLORD: AuthUserLike = {
    id: '30',
    role: UserRole.LANDLORD,
    status: 'ACTIVE',
    verified: true,
    profileScore: null,
  };

  type AuthUserLike = {
    id: string;
    role: UserRole;
    status: string;
    verified: boolean;
    profileScore: number | null;
  };

  const contextFor = (handler: (...args: never[]) => unknown, user?: AuthUserLike) =>
    ({
      getHandler: () => handler,
      getClass: () => InteractionsController,
      switchToHttp: () => ({ getRequest: () => ({ user }) }),
    }) as never;

  const runRoles = (method: keyof InteractionsController, user?: AuthUserLike) =>
    rolesGuard.canActivate(
      contextFor(
        InteractionsController.prototype[method] as (...args: never[]) => unknown,
        user,
      ),
    );

  it('el controller usa JwtAuthGuard y RolesGuard (ya no x-user-id)', () => {
    const guards = Reflect.getMetadata('__guards__', InteractionsController) as unknown[];
    expect(guards).toEqual(expect.arrayContaining([JwtAuthGuard, RolesGuard]));
    expect(guards).not.toContain(XUserIdGuard);
  });

  it('swipe exige TENANT: LANDLORD recibe 403 AUTH_ROLE_FORBIDDEN', () => {
    expect(runRoles('swipe', TENANT)).toBe(true);
    try {
      runRoles('swipe', LANDLORD);
      throw new Error('esperaba 403');
    } catch (error) {
      expect((error as HttpException).getStatus()).toBe(403);
      expect((error as HttpException).getResponse()).toMatchObject({
        code: 'AUTH_ROLE_FORBIDDEN',
      });
    }
  });

  it('bandeja y decisión exigen LANDLORD: TENANT recibe 403', () => {
    expect(runRoles('landlordLikes', LANDLORD)).toBe(true);
    expect(runRoles('decide', LANDLORD)).toBe(true);
    for (const method of ['landlordLikes', 'decide'] as const) {
      try {
        runRoles(method, TENANT);
        throw new Error('esperaba 403');
      } catch (error) {
        expect((error as HttpException).getStatus()).toBe(403);
        expect((error as HttpException).getResponse()).toMatchObject({
          code: 'AUTH_ROLE_FORBIDDEN',
        });
      }
    }
  });

  it('el historial lo puede leer cualquier usuario autenticado (sin @Roles)', () => {
    expect(runRoles('myInteractions', TENANT)).toBe(true);
    expect(runRoles('myInteractions', LANDLORD)).toBe(true);
  });

  it('los decoradores @Roles declaran el rol esperado en cada endpoint', () => {
    expect(reflector.get(ROLES_KEY, InteractionsController.prototype.swipe)).toEqual([
      UserRole.TENANT,
    ]);
    expect(
      reflector.get(ROLES_KEY, InteractionsController.prototype.landlordLikes),
    ).toEqual([UserRole.LANDLORD]);
    expect(reflector.get(ROLES_KEY, InteractionsController.prototype.decide)).toEqual([
      UserRole.LANDLORD,
    ]);
    // El historial es de cualquier usuario autenticado (sin @Roles).
    expect(reflector.get(ROLES_KEY, InteractionsController.prototype.myInteractions)).toBeUndefined();
  });
});
