import { HttpException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { CreatePropertySchema, UpdatePropertySchema, UserRole } from '@arriendos/api-types';
import { JwtAuthGuard, ROLES_KEY, RolesGuard } from '../auth';
import { XUserIdGuard, ZodValidationPipe } from '../interactions';
import { LandlordPropertiesController } from './landlord-properties.controller';
import { PropertiesController } from './properties.controller';

describe('PropertiesController (swipe-feed)', () => {
  let controller: PropertiesController;
  let service: { swipeFeed: jest.Mock };
  const reflector = new Reflector();
  const rolesGuard = new RolesGuard(reflector);

  const tenant = { id: '7', role: 'TENANT', status: 'ACTIVE', verified: false, profileScore: 80 };
  const landlord = { id: '8', role: 'LANDLORD', status: 'ACTIVE', verified: false, profileScore: 60 };

  type AuthUserLike = typeof tenant | typeof landlord;

  const contextFor = (handler: (...args: never[]) => unknown, user?: AuthUserLike) =>
    ({
      getHandler: () => handler,
      getClass: () => PropertiesController,
      switchToHttp: () => ({ getRequest: () => ({ user }) }),
    }) as never;

  const runRoles = (user?: AuthUserLike) =>
    rolesGuard.canActivate(
      contextFor(PropertiesController.prototype.swipeFeed as (...args: never[]) => unknown, user),
    );

  beforeEach(() => {
    service = { swipeFeed: jest.fn().mockResolvedValue({ items: [], nextCursor: null }) };
    controller = new PropertiesController(service as never);
  });

  it('usa JwtAuthGuard y RolesGuard (no XUserIdGuard)', () => {
    const guards: unknown[] = Reflect.getMetadata('__guards__', PropertiesController) ?? [];
    expect(guards).toEqual(expect.arrayContaining([JwtAuthGuard, RolesGuard]));
    expect(guards).not.toContain(XUserIdGuard);
  });

  it('@Roles declara TENANT en swipeFeed', () => {
    expect(reflector.get(ROLES_KEY, PropertiesController.prototype.swipeFeed)).toEqual([
      UserRole.TENANT,
    ]);
  });

  it('un LANDLORD recibe 403 (RolesGuard) y el servicio no se invoca', () => {
    try {
      runRoles(landlord);
      throw new Error('esperaba 403');
    } catch (error) {
      expect((error as HttpException).getStatus()).toBe(403);
      expect((error as HttpException).getResponse()).toMatchObject({
        code: 'AUTH_ROLE_FORBIDDEN',
      });
    }
    expect(service.swipeFeed).not.toHaveBeenCalled();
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
    expect(service.swipeFeed).not.toHaveBeenCalled();
  });

  it('un TENANT pasa el RolesGuard', () => {
    expect(runRoles(tenant)).toBe(true);
  });

  it('pasa el id autenticado como tenant y el cursor de la query', async () => {
    await controller.swipeFeed(tenant as never, { cursor: '99' });

    expect(service.swipeFeed).toHaveBeenCalledWith({ tenantId: '7', cursor: '99' });
  });
});

describe('LandlordPropertiesController', () => {
  let controller: LandlordPropertiesController;
  let service: { publish: jest.Mock; listMine: jest.Mock; update: jest.Mock; deactivate: jest.Mock };
  const reflector = new Reflector();
  const rolesGuard = new RolesGuard(reflector);

  type AuthUserLike = {
    id: string;
    role: UserRole;
    status: 'ACTIVE';
    verified: boolean;
    profileScore: number | null;
  };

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
    verified: false,
    profileScore: null,
  };

  const body = {
    type: 'APARTMENT' as const,
    address: 'Calle 1 #2-3',
    neighborhood: 'Chapinero',
    price: 1_000_000,
    bedrooms: 2,
    bathrooms: 2,
    rules: [{ ruleType: 'PETS' as const, value: 'ALLOWED' }],
    photos: [
      { storageRef: 'https://picsum.photos/seed/arriendo1/800/600', position: 0 },
      { storageRef: 'https://picsum.photos/seed/arriendo2/800/600', position: 1 },
      { storageRef: 'https://picsum.photos/seed/arriendo3/800/600', position: 2 },
    ],
    questionnaire: {
      condition: 'NEW_OR_REMODELED' as const,
      lighting: 'EXCELLENT' as const,
      security: 'FULL' as const,
      hasLivingRoom: true,
      hasDiningRoom: true,
      hasParking: true,
    },
  };

  const contextFor = (handler: (...args: never[]) => unknown, user?: AuthUserLike) =>
    ({
      getHandler: () => handler,
      getClass: () => LandlordPropertiesController,
      switchToHttp: () => ({ getRequest: () => ({ user }) }),
    }) as never;

  const runRoles = (method: 'publish' | 'listMine' | 'update' | 'deactivate', user?: AuthUserLike) =>
    rolesGuard.canActivate(
      contextFor(LandlordPropertiesController.prototype[method] as (...args: never[]) => unknown, user),
    );

  beforeEach(() => {
    service = {
      publish: jest.fn().mockResolvedValue({ id: '1', price: '1000000' }),
      listMine: jest.fn().mockResolvedValue([]),
      update: jest.fn().mockResolvedValue({ id: '1', price: '900000' }),
      deactivate: jest.fn().mockResolvedValue({ id: '1', status: 'DEACTIVATED' }),
    };
    controller = new LandlordPropertiesController(service as never);
  });

  it('usa JwtAuthGuard y RolesGuard (no XUserIdGuard)', () => {
    const guards: unknown[] = Reflect.getMetadata('__guards__', LandlordPropertiesController) ?? [];
    expect(guards).toEqual(expect.arrayContaining([JwtAuthGuard, RolesGuard]));
    expect(guards).not.toContain(XUserIdGuard);
  });

  it('un TENANT recibe 403 en publish, listMine, update y deactivate', () => {
    expect(runRoles('publish', LANDLORD)).toBe(true);
    expect(runRoles('listMine', LANDLORD)).toBe(true);
    expect(runRoles('update', LANDLORD)).toBe(true);
    expect(runRoles('deactivate', LANDLORD)).toBe(true);
    for (const method of ['publish', 'listMine', 'update', 'deactivate'] as const) {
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

  it('@Roles declara LANDLORD en publish, listMine, update y deactivate', () => {
    expect(reflector.get(ROLES_KEY, LandlordPropertiesController.prototype.publish)).toEqual([
      UserRole.LANDLORD,
    ]);
    expect(reflector.get(ROLES_KEY, LandlordPropertiesController.prototype.listMine)).toEqual([
      UserRole.LANDLORD,
    ]);
    expect(reflector.get(ROLES_KEY, LandlordPropertiesController.prototype.update)).toEqual([
      UserRole.LANDLORD,
    ]);
    expect(reflector.get(ROLES_KEY, LandlordPropertiesController.prototype.deactivate)).toEqual([
      UserRole.LANDLORD,
    ]);
  });

  it('publish pasa el id del usuario autenticado como landlord', async () => {
    await controller.publish(LANDLORD as never, body as never);

    expect(service.publish).toHaveBeenCalledWith(
      expect.objectContaining({ landlordId: '30', neighborhood: 'Chapinero' }),
    );
  });

  it('listMine usa solo el id del arrendador autenticado', async () => {
    await controller.listMine(LANDLORD as never);

    expect(service.listMine).toHaveBeenCalledWith('30');
  });

  it('update pasa landlordId, id de la URL y el body al servicio', async () => {
    await controller.update(LANDLORD as never, '42' as never, { price: 900_000 } as never);

    expect(service.update).toHaveBeenCalledWith({
      landlordId: '30',
      propertyId: '42',
      price: 900_000,
    });
  });

  it('UpdatePropertySchema rechaza un price no positivo con 400 VALIDATION_ERROR', () => {
    const pipe = new ZodValidationPipe(UpdatePropertySchema);

    try {
      pipe.transform({ price: -5 });
      throw new Error('esperaba 400');
    } catch (error) {
      expect((error as HttpException).getStatus()).toBe(400);
      expect((error as HttpException).getResponse()).toMatchObject({
        code: 'VALIDATION_ERROR',
      });
    }
  });

  it('CreatePropertySchema rechaza una regla en el formato legado SI con 400 VALIDATION_ERROR', () => {
    const pipe = new ZodValidationPipe(CreatePropertySchema);

    try {
      pipe.transform({
        ...body,
        rules: [{ ruleType: 'PETS', value: 'SI' }],
      });
      throw new Error('esperaba 400');
    } catch (error) {
      expect((error as HttpException).getStatus()).toBe(400);
      expect((error as HttpException).getResponse()).toMatchObject({
        code: 'VALIDATION_ERROR',
        detail: expect.stringContaining('rules.0.value'),
      });
    }
  });

  it('CreatePropertySchema acepta una regla booleana en el formato nuevo', () => {
    const pipe = new ZodValidationPipe(CreatePropertySchema);

    expect(pipe.transform(body)).toMatchObject({
      rules: [{ ruleType: 'PETS', value: 'ALLOWED' }],
    });
  });

  it('CreatePropertySchema rechaza menos de 3 fotos con 400 VALIDATION_ERROR', () => {
    const pipe = new ZodValidationPipe(CreatePropertySchema);

    try {
      pipe.transform({ ...body, photos: body.photos.slice(0, 2) });
      throw new Error('esperaba 400');
    } catch (error) {
      expect((error as HttpException).getStatus()).toBe(400);
      expect((error as HttpException).getResponse()).toMatchObject({
        code: 'VALIDATION_ERROR',
        detail: expect.stringContaining('photos'),
      });
    }
  });

  it('CreatePropertySchema rechaza una foto sin https con 400 VALIDATION_ERROR', () => {
    const pipe = new ZodValidationPipe(CreatePropertySchema);

    try {
      pipe.transform({
        ...body,
        photos: [{ storageRef: 'http://insecure.example/foto.jpg', position: 0 }, ...body.photos],
      });
      throw new Error('esperaba 400');
    } catch (error) {
      expect((error as HttpException).getStatus()).toBe(400);
      expect((error as HttpException).getResponse()).toMatchObject({
        code: 'VALIDATION_ERROR',
        detail: expect.stringContaining('https://'),
      });
    }
  });

  it('deactivate pasa el id del arrendador autenticado y el id de la URL', async () => {
    await controller.deactivate(LANDLORD as never, '42' as never);

    expect(service.deactivate).toHaveBeenCalledWith('30', '42');
  });
});
