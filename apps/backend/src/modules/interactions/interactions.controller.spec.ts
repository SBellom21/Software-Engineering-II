import { HttpException, UnauthorizedException } from '@nestjs/common';
import { DecisionSchema, IdParamSchema, SwipeSchema } from '@arriendos/api-types';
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

  it('NO se activa en producción (TODO: reemplazar por JwtAuthGuard)', async () => {
    process.env.NODE_ENV = 'production';
    await expect(
      guard.canActivate(makeContext({ 'x-user-id': '20' })),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(prisma.user.findUnique).not.toHaveBeenCalled();
  });
});
