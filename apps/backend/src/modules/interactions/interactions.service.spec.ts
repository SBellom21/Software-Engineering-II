import { HttpException } from '@nestjs/common';
import { DomainErrorCode } from '@arriendos/api-types';
import { InteractionsService } from './interactions.service';

function createPrismaMock() {
  const tx = {
    like: { create: jest.fn(), update: jest.fn(), updateMany: jest.fn() },
    interactionLog: { create: jest.fn() },
    match: { create: jest.fn() },
    officialRequest: { create: jest.fn() },
    notification: { create: jest.fn() },
  };
  const prisma: any = {
    user: { findUnique: jest.fn() },
    property: { findUnique: jest.fn() },
    like: {
      findUnique: jest.fn(),
      findMany: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
    },
    interactionLog: { create: jest.fn(), findFirst: jest.fn(), findMany: jest.fn() },
    rankingWeight: { findFirst: jest.fn() },
    notification: { create: jest.fn() },
    $queryRaw: jest.fn(),
    $transaction: jest.fn(),
    __tx: tx,
  };
  prisma.$transaction.mockImplementation(async (arg: any) =>
    Array.isArray(arg) ? Promise.all(arg) : arg(tx),
  );
  return { prisma, tx };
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

const TENANT = {
  id: BigInt(20),
  fullName: 'Ana Tenant',
  role: 'TENANT',
  status: 'ACTIVE',
  profileScore: 80,
  verified: false,
};

const PROPERTY = {
  id: BigInt(100),
  landlordId: BigInt(10),
  status: 'AVAILABLE',
  address: 'Calle 1 #2-3',
  neighborhood: 'Centro',
  verified: false,
};

describe('InteractionsService', () => {
  let service: InteractionsService;
  let prisma: any;
  let tx: any;

  beforeEach(() => {
    ({ prisma, tx } = createPrismaMock());
    service = new InteractionsService(prisma);
    prisma.user.findUnique.mockResolvedValue(TENANT);
    prisma.property.findUnique.mockResolvedValue(PROPERTY);
    prisma.like.findUnique.mockResolvedValue(null);
    prisma.interactionLog.findFirst.mockResolvedValue(null);
  });

  describe('swipe', () => {
    it('LEFT registra InteractionLog(PASS) sin crear Like', async () => {
      prisma.interactionLog.create.mockResolvedValue({ createdAt: new Date() });

      const result = await service.swipe({
        tenantId: '20',
        propertyId: '100',
        direction: 'LEFT',
        rulesConfirmed: false,
      });

      expect(prisma.like.create).not.toHaveBeenCalled();
      expect(prisma.interactionLog.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ action: 'PASS', userId: BigInt(20), propertyId: BigInt(100) }),
        }),
      );
      expect(result).toMatchObject({ direction: 'LEFT', action: 'PASS' });
    });

    it('RIGHT crea Like PENDING + InteractionLog(LIKE) en una sola transacción', async () => {
      tx.like.create.mockResolvedValue({ id: BigInt(1), status: 'PENDING', createdAt: new Date() });
      tx.interactionLog.create.mockResolvedValue({ createdAt: new Date() });

      const result = await service.swipe({
        tenantId: '20',
        propertyId: '100',
        direction: 'RIGHT',
        rulesConfirmed: true,
      });

      expect(prisma.$transaction).toHaveBeenCalledTimes(1);
      expect(prisma.like.create).not.toHaveBeenCalled();
      expect(tx.like.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ status: 'PENDING', rulesConfirmed: true }),
        }),
      );
      expect(tx.interactionLog.create).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ action: 'LIKE' }) }),
      );
      expect(result).toMatchObject({ likeId: '1', status: 'PENDING' });
    });

    it('un segundo swipe devuelve 409 uniforme aunque el primero fuera un like', async () => {
      prisma.like.findUnique.mockResolvedValue({ id: BigInt(1), status: 'PENDING' });
      await expectProblem(
        service.swipe({ tenantId: '20', propertyId: '100', direction: 'LEFT', rulesConfirmed: false }),
        409,
        'SWIPE_ALREADY_RECORDED',
      );
    });

    it('el 409 del segundo swipe es idéntico sea like, pass o rechazo', async () => {
      prisma.like.findUnique.mockResolvedValue({ id: BigInt(1), status: 'PENDING' });
      let likeError = '';
      try {
        await service.swipe({ tenantId: '20', propertyId: '100', direction: 'RIGHT', rulesConfirmed: true });
      } catch (error) {
        likeError = ((error as HttpException).getResponse() as { detail: string }).detail;
      }

      prisma.like.findUnique.mockResolvedValue(null);
      prisma.interactionLog.findFirst.mockResolvedValue({ id: BigInt(5), action: 'PASS' });
      let passError = '';
      try {
        await service.swipe({ tenantId: '20', propertyId: '100', direction: 'RIGHT', rulesConfirmed: true });
      } catch (error) {
        passError = ((error as HttpException).getResponse() as { detail: string }).detail;
      }

      expect(likeError).toBeTruthy();
      expect(likeError).toBe(passError);
    });

    it('RIGHT sin rulesConfirmed responde 400 BR_09_RULES_NOT_CONFIRMED', async () => {
      await expectProblem(
        service.swipe({ tenantId: '20', propertyId: '100', direction: 'RIGHT', rulesConfirmed: false }),
        400,
        DomainErrorCode.BR_09_RULES_NOT_CONFIRMED,
      );
    });

    it('no permite like a la propiedad propia (403 BR_33)', async () => {
      prisma.property.findUnique.mockResolvedValue({ ...PROPERTY, landlordId: BigInt(20) });
      await expectProblem(
        service.swipe({ tenantId: '20', propertyId: '100', direction: 'RIGHT', rulesConfirmed: true }),
        403,
        DomainErrorCode.BR_33_SELF_INTERACTION_FORBIDDEN,
      );
    });

    it('rechaza swipe de cuenta no activa (403 BR_21)', async () => {
      prisma.user.findUnique.mockResolvedValue({ ...TENANT, status: 'SUSPENDED' });
      await expectProblem(
        service.swipe({ tenantId: '20', propertyId: '100', direction: 'LEFT', rulesConfirmed: false }),
        403,
        DomainErrorCode.BR_21_ACCOUNT_SUSPENDED,
      );
    });

    it('propiedad inexistente responde 404 RESOURCE_NOT_FOUND', async () => {
      prisma.property.findUnique.mockResolvedValue(null);
      await expectProblem(
        service.swipe({ tenantId: '20', propertyId: '999', direction: 'LEFT', rulesConfirmed: false }),
        404,
        DomainErrorCode.RESOURCE_NOT_FOUND,
      );
    });
  });

  describe('decide', () => {
    const LIKE_PENDING = {
      id: BigInt(7),
      tenantId: BigInt(20),
      propertyId: BigInt(100),
      status: 'PENDING',
      property: { landlordId: BigInt(10), status: 'AVAILABLE' as const },
    };

    beforeEach(() => {
      prisma.like.findUnique.mockResolvedValue(LIKE_PENDING);
    });

    it('REJECT actualiza a REJECTED con decidedAt y escribe Log(REJECT) sin notificación', async () => {
      prisma.like.update.mockResolvedValue({ ...LIKE_PENDING, status: 'REJECTED' });
      prisma.interactionLog.create.mockResolvedValue({});

      const result = await service.decide({ landlordId: '10', likeId: '7', decision: 'REJECTED' });

      expect(prisma.$transaction).toHaveBeenCalledTimes(1);
      expect(prisma.like.update).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ status: 'REJECTED' }) }),
      );
      expect(prisma.interactionLog.create).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ action: 'REJECT' }) }),
      );
      expect(prisma.notification.create).not.toHaveBeenCalled();
      expect(result).toMatchObject({ likeId: '7', status: 'REJECTED' });
    });

    it('ACCEPT hace UNA transacción con Match + OfficialRequest + Logs + Notification MATCH', async () => {
      tx.like.updateMany.mockResolvedValue({ count: 1 });
      tx.match.create.mockResolvedValue({ id: BigInt(50) });
      tx.officialRequest.create.mockResolvedValue({ id: BigInt(60) });
      tx.interactionLog.create.mockResolvedValue({});
      tx.notification.create.mockResolvedValue({});

      const result = await service.decide({ landlordId: '10', likeId: '7', decision: 'ACCEPTED' });

      expect(prisma.$transaction).toHaveBeenCalledTimes(1);
      expect(tx.like.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: expect.objectContaining({ id: BigInt(7), status: 'PENDING' }) }),
      );
      expect(tx.match.create).toHaveBeenCalledWith({ data: { likeId: BigInt(7) } });
      expect(tx.officialRequest.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          tenantId: BigInt(20),
          propertyId: BigInt(100),
          matchId: BigInt(50),
          origin: 'MATCH',
          sentBy: 'SYSTEM',
          rulesConfirmed: true,
        }),
      });
      expect(tx.interactionLog.create).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ action: 'ACCEPT', userId: BigInt(10) }) }),
      );
      expect(tx.interactionLog.create).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ action: 'MATCH', userId: BigInt(20) }) }),
      );
      expect(tx.notification.create).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ userId: BigInt(20), type: 'MATCH' }) }),
      );
      expect(result).toMatchObject({ likeId: '7', status: 'ACCEPTED', matchId: '50' });
    });

    it('rollback: si un paso de ACCEPT falla, el error se propaga y no hay escrituras fuera de la transacción', async () => {
      tx.like.updateMany.mockResolvedValue({ count: 1 });
      tx.match.create.mockResolvedValue({ id: BigInt(50) });
      tx.officialRequest.create.mockResolvedValue({ id: BigInt(60) });
      tx.interactionLog.create.mockResolvedValue({});
      tx.notification.create.mockRejectedValue(new Error('db down'));

      await expect(service.decide({ landlordId: '10', likeId: '7', decision: 'ACCEPTED' })).rejects.toThrow('db down');

      expect(prisma.$transaction).toHaveBeenCalledTimes(1);
      expect(prisma.like.updateMany).not.toHaveBeenCalled();
      expect(prisma.like.update).not.toHaveBeenCalled();
      expect(prisma.notification.create).not.toHaveBeenCalled();
    });

    it('ACCEPT sobre una propiedad que no está AVAILABLE responde 409 y no escribe', async () => {
      prisma.like.findUnique.mockResolvedValue({
        ...LIKE_PENDING,
        property: { landlordId: BigInt(10), status: 'DEACTIVATED' },
      });

      await expectProblem(
        service.decide({ landlordId: '10', likeId: '7', decision: 'ACCEPTED' }),
        409,
        'PROPERTY_NOT_AVAILABLE_ON_ACCEPT',
      );
      expect(prisma.$transaction).not.toHaveBeenCalled();
      expect(tx.like.updateMany).not.toHaveBeenCalled();
      expect(tx.match.create).not.toHaveBeenCalled();
    });

    it('REJECT de un like sigue permitido aunque la propiedad ya no esté AVAILABLE', async () => {
      prisma.like.findUnique.mockResolvedValue({
        ...LIKE_PENDING,
        property: { landlordId: BigInt(10), status: 'DEACTIVATED' },
      });
      prisma.like.update.mockResolvedValue({ ...LIKE_PENDING, status: 'REJECTED' });
      prisma.interactionLog.create.mockResolvedValue({});

      const result = await service.decide({ landlordId: '10', likeId: '7', decision: 'REJECTED' });

      expect(result).toMatchObject({ likeId: '7', status: 'REJECTED' });
      expect(prisma.like.update).toHaveBeenCalled();
    });

    it('inmutabilidad: no se puede aceptar un like ya REJECTED (reject -> accept) y no escribe nada', async () => {
      prisma.like.findUnique.mockResolvedValue({ ...LIKE_PENDING, status: 'REJECTED' });

      await expectProblem(
        service.decide({ landlordId: '10', likeId: '7', decision: 'ACCEPTED' }),
        409,
        DomainErrorCode.BR_49_DECISION_IMMUTABLE,
      );
      expect(prisma.$transaction).not.toHaveBeenCalled();
      expect(tx.like.updateMany).not.toHaveBeenCalled();
    });

    it('inmutabilidad: no se puede rechazar un like ya ACCEPTED', async () => {
      prisma.like.findUnique.mockResolvedValue({ ...LIKE_PENDING, status: 'ACCEPTED' });
      await expectProblem(
        service.decide({ landlordId: '10', likeId: '7', decision: 'REJECTED' }),
        409,
        DomainErrorCode.BR_49_DECISION_IMMUTABLE,
      );
    });

    it('un tercero no puede decidir un like ajeno (403)', async () => {
      await expectProblem(
        service.decide({ landlordId: '99', likeId: '7', decision: 'ACCEPTED' }),
        403,
        'FORBIDDEN',
      );
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('like inexistente responde 404', async () => {
      prisma.like.findUnique.mockResolvedValue(null);
      await expectProblem(
        service.decide({ landlordId: '10', likeId: '404', decision: 'ACCEPTED' }),
        404,
        DomainErrorCode.RESOURCE_NOT_FOUND,
      );
    });
  });

  describe('landlordInbox', () => {
    beforeEach(() => {
      prisma.rankingWeight.findFirst.mockResolvedValue({
        scoreWeight: 1,
        verifiedBonus: 15,
        starsWeight: 2,
      });
      prisma.like.findMany.mockResolvedValue([]);
      prisma.$queryRaw.mockResolvedValue([]);
    });

    it('rechaza si la propiedad no es del landlord (403)', async () => {
      await expectProblem(service.landlordInbox('99', '100'), 403, 'FORBIDDEN');
      expect(prisma.rankingWeight.findFirst).not.toHaveBeenCalled();
    });

    it('sin RankingWeight activo responde 503 sin inventar valores', async () => {
      prisma.rankingWeight.findFirst.mockResolvedValue(null);
      await expectProblem(service.landlordInbox('10', '100'), 503, 'RANKING_WEIGHT_MISSING');
    });

    it('consulta solo likes PENDING de la propiedad', async () => {
      await service.landlordInbox('10', '100');
      expect(prisma.like.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { propertyId: BigInt(100), status: 'PENDING' },
        }),
      );
    });

    it('ordena la bandeja por calculateVisibilityScore DESC', async () => {
      const like = (tenant: any) => ({
        id: BigInt(tenant.id),
        tenantId: BigInt(tenant.id),
        status: 'PENDING',
        createdAt: new Date(),
        tenant,
      });
      const tenants = [
        { id: 21, fullName: 'A', profileScore: 50, verified: false },
        { id: 22, fullName: 'B', profileScore: 90, verified: true },
        { id: 23, fullName: 'C', profileScore: 30, verified: true },
      ];
      prisma.like.findMany.mockResolvedValue(tenants.map(like));
      prisma.$queryRaw.mockResolvedValue([
        { tenant_id: BigInt(21), avg_stars: '5.00' },
        { tenant_id: BigInt(22), avg_stars: '1.00' },
        { tenant_id: BigInt(23), avg_stars: '3.00' },
      ]);

      const result = await service.landlordInbox('10', '100');

      // A: 50*1 + 0 + 5*2 = 60 | B: 90*1 + 15 + 1*2 = 107 | C: 30*1 + 15 + 3*2 = 51
      expect(result.likes.map((entry: any) => entry.tenant.id)).toEqual(['22', '21', '23']);
      expect(result.likes[0]).toEqual(expect.objectContaining({ visibilityScore: 107 }));
    });

    it('usa avgStars = 5 cuando el tenant no tiene calificaciones', async () => {
      prisma.like.findMany.mockResolvedValue([
        {
          id: BigInt(30),
          tenantId: BigInt(24),
          status: 'PENDING',
          createdAt: new Date(),
          tenant: { id: 24, fullName: 'D', profileScore: 10, verified: false },
        },
      ]);
      prisma.$queryRaw.mockResolvedValue([]);

      const result = await service.landlordInbox('10', '100');

      // 10*1 + 0 + 5*2 = 20
      expect(result.likes[0]).toEqual(expect.objectContaining({ visibilityScore: 20 }));
    });
  });

  describe('myHistory', () => {
    it('expone REJECTED como PENDING ("no reply yet") en los likes del tenant', async () => {
      prisma.like.findMany.mockResolvedValue([
        {
          id: BigInt(1),
          status: 'REJECTED',
          createdAt: new Date(),
          property: { id: BigInt(100), address: 'Calle 1', neighborhood: 'Centro' },
        },
        {
          id: BigInt(2),
          status: 'ACCEPTED',
          createdAt: new Date(),
          property: { id: BigInt(101), address: 'Calle 2', neighborhood: 'Norte' },
        },
      ]);
      prisma.interactionLog.findMany.mockResolvedValue([]);

      const result = await service.myHistory('20');

      expect(result.likes[0]).toMatchObject({ status: 'PENDING', reply: 'no reply yet' });
      expect(result.likes[1]).toMatchObject({ status: 'ACCEPTED', reply: 'matched' });
      const serialized = JSON.stringify(result);
      expect(serialized).not.toContain('REJECTED');
    });

    it('consulta solo likes y logs del usuario autenticado', async () => {
      prisma.like.findMany.mockResolvedValue([]);
      prisma.interactionLog.findMany.mockResolvedValue([]);

      await service.myHistory('20');

      expect(prisma.like.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { tenantId: BigInt(20) } }),
      );
      expect(prisma.interactionLog.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { userId: BigInt(20) } }),
      );
    });

    it('nunca expone REJECTED en los resultados de interaction_log', async () => {
      prisma.like.findMany.mockResolvedValue([]);
      prisma.interactionLog.findMany.mockResolvedValue([
        { action: 'LIKE', propertyId: BigInt(100), result: 'PENDING', createdAt: new Date() },
        { action: 'REJECT', propertyId: BigInt(100), result: 'REJECTED', createdAt: new Date() },
      ]);

      const result = await service.myHistory('20');

      expect(result.interactions.map((entry: any) => entry.result)).toEqual(['PENDING', 'PENDING']);
      expect(JSON.stringify(result)).not.toContain('REJECTED');
    });
  });
});
