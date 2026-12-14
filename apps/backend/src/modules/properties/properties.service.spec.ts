import { HttpException } from '@nestjs/common';
import { CreatePropertyDto, PropertyQuestionnaire, PropertyType } from '@arriendos/api-types';
import { Prisma } from '@prisma/client';
import { PropertiesService } from './properties.service';

const questionnaire: PropertyQuestionnaire = {
  condition: 'NEW_OR_REMODELED',
  lighting: 'EXCELLENT',
  security: 'FULL',
  hasLivingRoom: true,
  hasDiningRoom: true,
  hasParking: true,
};

const photos = [
  { storageRef: 'https://picsum.photos/seed/arriendo1/800/600', position: 0 },
  { storageRef: 'https://picsum.photos/seed/arriendo2/800/600', position: 1 },
  { storageRef: 'https://picsum.photos/seed/arriendo3/800/600', position: 2 },
];

const basePublish: CreatePropertyDto & { landlordId: string } = {
  landlordId: '10',
  type: PropertyType.APARTMENT,
  address: 'Calle 1 #2-3',
  neighborhood: 'Chapinero',
  price: 1_000_000,
  bedrooms: 2,
  bathrooms: 2,
  rules: [{ ruleType: 'PETS', value: 'ALLOWED' }],
  photos,
  questionnaire,
};

function createPrismaMock() {
  const tx = {
    scoringModel: { findFirst: jest.fn() },
    property: {
      create: jest.fn(),
      findUnique: jest.fn(),
      findUniqueOrThrow: jest.fn(),
      findMany: jest.fn(),
      update: jest.fn(),
    },
    propertyRule: { createMany: jest.fn(), deleteMany: jest.fn() },
    propertyPhoto: { createMany: jest.fn() },
    surveyResponse: { create: jest.fn(), findFirst: jest.fn(), updateMany: jest.fn() },
    lease: { findFirst: jest.fn() },
    like: { findMany: jest.fn(), update: jest.fn() },
    officialRequest: { updateMany: jest.fn() },
    interactionLog: { create: jest.fn() },
    notification: { create: jest.fn() },
    match: { create: jest.fn(), update: jest.fn(), delete: jest.fn(), deleteMany: jest.fn() },
    $queryRaw: jest.fn(),
  };
  const prisma: any = {
    property: { findMany: jest.fn() },
    $transaction: jest.fn(),
    __tx: tx,
  };
  prisma.$transaction.mockImplementation(async (arg: any) =>
    typeof arg === 'function' ? arg(tx) : Promise.all(arg),
  );
  return { prisma, tx };
}

function fullRow(id: number) {
  return {
    id: BigInt(id),
    landlordId: BigInt(10),
    title: 'Depto lindo',
    type: 'APARTMENT' as const,
    address: 'Calle 1 #2-3',
    city: 'Bogotá D.C.',
    neighborhood: 'Chapinero',
    price: new Prisma.Decimal('1000000'),
    bedrooms: 2,
    bathrooms: 2,
    areaM2: 65.5,
    floor: 3,
    amenities: ['gym'],
    status: 'AVAILABLE' as const,
    priceQualityScore: 86,
    verified: false,
    photos: [{ storageRef: 'photos/a.webp', position: 0 }],
    rules: [{ ruleType: 'PETS' as const, value: 'ALLOWED' }],
    // Incluye campos extra (bedrooms/price/…) como el answers JsonB real.
    surveyResponses: [
      {
        answers: {
          ...questionnaire,
          bedrooms: 2,
          bathrooms: 2,
          price: 1_000_000,
          neighborhoodAvgPrice: 1_000_000,
          comparableCount: 10,
        },
      },
    ],
  };
}

describe('PropertiesService.publish', () => {
  let service: PropertiesService;
  let prisma: any;
  let tx: any;

  beforeEach(() => {
    ({ prisma, tx } = createPrismaMock());
    service = new PropertiesService(prisma);
    tx.scoringModel.findFirst.mockResolvedValue({ id: BigInt(1), target: 'PROPERTY', active: true });
    tx.$queryRaw.mockResolvedValue([{ count: BigInt(10), avg_price: '1000000' }]);
    tx.property.create.mockResolvedValue(fullRow(1));
    tx.property.findUniqueOrThrow.mockResolvedValue(fullRow(1));
    tx.propertyRule.createMany.mockResolvedValue({ count: 1 });
    tx.propertyPhoto.createMany.mockResolvedValue({ count: 0 });
    tx.surveyResponse.create.mockResolvedValue({});
  });

  it('crea propiedad, reglas, cuestionario y puntaje en UNA transacción', async () => {
    const result = await service.publish(basePublish);

    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(tx.property.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          landlordId: BigInt(10),
          city: 'Bogotá D.C.',
          status: 'AVAILABLE',
          neighborhood: 'Chapinero',
        }),
      }),
    );
    expect(tx.propertyRule.createMany).toHaveBeenCalledWith({
      data: [
        expect.objectContaining({ ruleType: 'PETS', value: 'ALLOWED' }),
      ],
    });
    expect(tx.propertyPhoto.createMany).toHaveBeenCalledWith({
      data: photos.map((photo) => expect.objectContaining(photo)),
    });
    // price == avg → banda 26 + máximos 60 = 86
    expect(tx.surveyResponse.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        target: 'PROPERTY',
        propertyId: BigInt(1),
        scoringModelId: BigInt(1),
        resultingScore: 86,
        answers: expect.objectContaining({
          condition: 'NEW_OR_REMODELED',
          comparableCount: 10,
        }),
      }),
    });
    expect(result.id).toBe('1');
    expect(result.price).toBe('1000000');
    expect(result.priceQualityScore).toBe(86);
    expect(result.city).toBe('Bogotá D.C.');
    expect(result.questionnaire).toEqual(questionnaire);
  });

  it('rollback: si falla el cuestionario, el error se propaga (misma transacción)', async () => {
    tx.surveyResponse.create.mockRejectedValue(new Error('survey down'));

    await expect(service.publish(basePublish)).rejects.toThrow('survey down');

    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(tx.property.create).toHaveBeenCalled();
    expect(tx.surveyResponse.create).toHaveBeenCalled();
    // Todo vivió dentro del callback de $transaction (Prisma hace rollback).
    expect(prisma.property.findMany).not.toHaveBeenCalled();
  });

  it('con menos de 5 comparables usa el puntaje intermedio de precio (26)', async () => {
    tx.$queryRaw.mockResolvedValue([{ count: BigInt(3), avg_price: '500000' }]);
    // Espacios+estado+iluminación+seguridad al máximo: 25+15+10+10 = 60; precio 26 → 86.
    tx.property.create.mockImplementation(async ({ data }: any) => ({
      ...fullRow(1),
      priceQualityScore: data.priceQualityScore,
    }));
    tx.property.findUniqueOrThrow.mockImplementation(async () => ({
      ...fullRow(1),
      priceQualityScore: 86,
    }));

    const result = await service.publish(basePublish);

    expect(tx.surveyResponse.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        resultingScore: 86,
        answers: expect.objectContaining({ comparableCount: 3 }),
      }),
    });
    expect(result.priceQualityScore).toBe(86);
  });

  it('el SQL de comparables usa LOWER(TRIM(neighborhood)) y solo AVAILABLE', async () => {
    await service.publish(basePublish);

    expect(tx.$queryRaw).toHaveBeenCalledTimes(1);
    const [strings, ...values] = tx.$queryRaw.mock.calls[0] as [TemplateStringsArray, ...unknown[]];
    const sql = strings.join('|');
    expect(sql).toContain('LOWER(TRIM("neighborhood"))');
    expect(sql).toContain('"status" = \'AVAILABLE\'');
    expect(values).toContain('Chapinero');
    // La propiedad nueva aún no existe: no se insertó antes de contar.
    expect(tx.property.create.mock.invocationCallOrder[0]).toBeGreaterThan(
      tx.$queryRaw.mock.invocationCallOrder[0],
    );
  });

  it('sin ScoringModel activo devuelve 503 y no escribe nada', async () => {
    tx.scoringModel.findFirst.mockResolvedValue(null);

    const error = await service.publish(basePublish).catch((caught) => caught);

    expect(error).toBeInstanceOf(HttpException);
    expect((error as HttpException).getStatus()).toBe(503);
    expect(((error as HttpException).getResponse() as { code: string }).code).toBe(
      'SCORING_MODEL_MISSING',
    );
    expect(tx.property.create).not.toHaveBeenCalled();
  });
});

describe('PropertiesService.listMine', () => {
  it('filtra solo por landlordId del autenticado', async () => {
    const { prisma } = createPrismaMock();
    prisma.property.findMany.mockResolvedValue([]);
    const service = new PropertiesService(prisma);

    await service.listMine('42');

    expect(prisma.property.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { landlordId: BigInt(42) } }),
    );
  });

  it('no devuelve propiedades ajenas (el where es landlordId propio)', async () => {
    const { prisma } = createPrismaMock();
    prisma.property.findMany.mockResolvedValue([]);
    const service = new PropertiesService(prisma);

    await service.listMine('42');
    await service.listMine('43');

    const where1 = prisma.property.findMany.mock.calls[0][0].where;
    const where2 = prisma.property.findMany.mock.calls[1][0].where;
    expect(where1).toEqual({ landlordId: BigInt(42) });
    expect(where2).toEqual({ landlordId: BigInt(43) });
    expect(where1).not.toEqual(where2);
  });

  it('incluye el cuestionario PROPERTY en la MISMA consulta (una sola query, sin N+1)', async () => {
    const { prisma } = createPrismaMock();
    prisma.property.findMany.mockResolvedValue([fullRow(1)]);
    const service = new PropertiesService(prisma);

    const properties = await service.listMine('42');

    // toEqual estricto: answers JsonB trae bedrooms/price además de las 6
    // respuestas, y solo se deben devolver los campos del cuestionario.
    expect(properties[0]?.questionnaire).toEqual(questionnaire);
    expect(prisma.property.findMany).toHaveBeenCalledTimes(1);
    expect(prisma.surveyResponse).toBeUndefined();
  });

  it('devuelve questionnaire null cuando no hay SurveyResponse de la propiedad', async () => {
    const { prisma } = createPrismaMock();
    prisma.property.findMany.mockResolvedValue([{ ...fullRow(1), surveyResponses: [] }]);
    const service = new PropertiesService(prisma);

    const properties = await service.listMine('42');

    expect(properties[0]?.questionnaire).toBeNull();
  });
});

describe('PropertiesService.update (PATCH)', () => {
  let service: PropertiesService;
  let prisma: any;
  let tx: any;

  const baseUpdate = {
    landlordId: '10',
    propertyId: '1',
    price: 500_000,
    rules: [{ ruleType: 'SMOKERS' as const, value: 'NOT_ALLOWED' }],
    questionnaire,
  };

  beforeEach(() => {
    ({ prisma, tx } = createPrismaMock());
    service = new PropertiesService(prisma);
    tx.property.findUnique.mockResolvedValue(fullRow(1));
    tx.$queryRaw.mockResolvedValue([{ count: BigInt(10), avg_price: '1000000' }]);
    tx.property.update.mockImplementation(async ({ data }: any) => ({
      ...fullRow(1),
      ...data,
      price: data.price ?? fullRow(1).price,
    }));
    tx.property.findUniqueOrThrow.mockResolvedValue(fullRow(1));
    tx.propertyRule.deleteMany.mockResolvedValue({ count: 1 });
    tx.propertyRule.createMany.mockResolvedValue({ count: 1 });
    tx.surveyResponse.findFirst.mockResolvedValue({ id: BigInt(5), target: 'PROPERTY' });
    tx.surveyResponse.updateMany.mockResolvedValue({ count: 1 });
  });

  it('el dueño edita la MISMA fila y recalcula el puntaje en UNA transacción', async () => {
    const result = await service.update(baseUpdate);

    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(tx.property.create).not.toHaveBeenCalled();
    expect(tx.property.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: BigInt(1) },
        data: expect.objectContaining({
          price: new Prisma.Decimal(500_000),
          // precio 0.5x del promedio (≥5 comparables) → 40 + 60 = 100 (antes 86)
          priceQualityScore: 100,
        }),
      }),
    );
    expect(result.priceQualityScore).toBe(100);
    expect(result.id).toBe('1');
  });

  it('reemplaza las reglas (deleteMany + createMany) sobre la propiedad', async () => {
    await service.update(baseUpdate);

    expect(tx.propertyRule.deleteMany).toHaveBeenCalledWith({ where: { propertyId: BigInt(1) } });
    expect(tx.propertyRule.createMany).toHaveBeenCalledWith({
      data: [expect.objectContaining({ ruleType: 'SMOKERS', value: 'NOT_ALLOWED' })],
    });
    expect(tx.propertyRule.createMany.mock.invocationCallOrder[0]).toBeGreaterThan(
      tx.propertyRule.deleteMany.mock.invocationCallOrder[0],
    );
  });

  it('excluye la propia de los comparables (AND "id" <> propiedad)', async () => {
    await service.update(baseUpdate);

    const [strings, ...values] = tx.$queryRaw.mock.calls[0] as [TemplateStringsArray, ...unknown[]];
    expect(strings.join('|')).toContain('"id" <>');
    expect(values).toContain(BigInt(1));
  });

  it('actualiza el SurveyResponse existente sin duplicarlo', async () => {
    await service.update(baseUpdate);

    expect(tx.surveyResponse.updateMany).toHaveBeenCalledWith({
      where: { target: 'PROPERTY', propertyId: BigInt(1) },
      data: expect.objectContaining({
        resultingScore: 100,
        answers: expect.objectContaining({ price: 500_000, condition: 'NEW_OR_REMODELED' }),
      }),
    });
    expect(tx.surveyResponse.create).not.toHaveBeenCalled();
  });

  it('si no hubiera SurveyResponse lo crea una sola vez (con ScoringModel activo)', async () => {
    tx.surveyResponse.findFirst.mockResolvedValue(null);
    tx.scoringModel.findFirst.mockResolvedValue({ id: BigInt(1), target: 'PROPERTY', active: true });

    await service.update({ ...baseUpdate, rules: undefined });

    expect(tx.surveyResponse.create).toHaveBeenCalledTimes(1);
    expect(tx.surveyResponse.updateMany).not.toHaveBeenCalled();
    expect(tx.propertyRule.deleteMany).not.toHaveBeenCalled();
  });

  it('rollback: si falla el SurveyResponse, el error se propaga (misma transacción)', async () => {
    tx.surveyResponse.updateMany.mockRejectedValue(new Error('survey down'));

    await expect(service.update(baseUpdate)).rejects.toThrow('survey down');

    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(tx.property.update).toHaveBeenCalled();
  });

  it('una propiedad ajena responde 404 uniforme (no 403) y no escribe', async () => {
    tx.property.findUnique.mockResolvedValue({ ...fullRow(1), landlordId: BigInt(99) });

    const error = await service.update(baseUpdate).catch((caught) => caught);

    expect(error).toBeInstanceOf(HttpException);
    expect((error as HttpException).getStatus()).toBe(404);
    expect(((error as HttpException).getResponse() as { code: string }).code).toBe(
      'PROPERTY_NOT_FOUND',
    );
    expect(tx.property.update).not.toHaveBeenCalled();
  });

  it('una propiedad inexistente responde el mismo 404', async () => {
    tx.property.findUnique.mockResolvedValue(null);

    const error = await service.update(baseUpdate).catch((caught) => caught);

    expect((error as HttpException).getStatus()).toBe(404);
    expect(tx.property.update).not.toHaveBeenCalled();
  });

  it('editar una propiedad DEACTIVATED falla con 409 y no escribe', async () => {
    tx.property.findUnique.mockResolvedValue({ ...fullRow(1), status: 'DEACTIVATED' });

    const error = await service.update(baseUpdate).catch((caught) => caught);

    expect(error).toBeInstanceOf(HttpException);
    expect((error as HttpException).getStatus()).toBe(409);
    expect(((error as HttpException).getResponse() as { code: string }).code).toBe(
      'PROPERTY_DEACTIVATED',
    );
    expect(tx.property.update).not.toHaveBeenCalled();
    expect(tx.surveyResponse.updateMany).not.toHaveBeenCalled();
  });
});

describe('PropertiesService.deactivate (BR-32, alcance B)', () => {
  let service: PropertiesService;
  let prisma: any;
  let tx: any;

  const PENDING_LIKE = { id: BigInt(7), tenantId: BigInt(20), propertyId: BigInt(1), status: 'PENDING' };

  beforeEach(() => {
    ({ prisma, tx } = createPrismaMock());
    service = new PropertiesService(prisma);
    tx.property.findUnique.mockResolvedValue(fullRow(1));
    tx.lease.findFirst.mockResolvedValue(null);
    tx.like.findMany.mockResolvedValue([]);
    tx.officialRequest.updateMany.mockResolvedValue({ count: 0 });
    tx.property.update.mockImplementation(async ({ data }: any) => ({
      ...fullRow(1),
      ...data,
    }));
  });

  it('el dueño desactiva en UNA transacción: status + likes REJECTED + solicitudes CLOSED', async () => {
    tx.like.findMany.mockResolvedValue([PENDING_LIKE]);
    tx.officialRequest.updateMany.mockResolvedValue({ count: 2 });
    tx.interactionLog.create.mockResolvedValue({});

    const result = await service.deactivate('10', '1');

    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(tx.property.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: BigInt(1) },
        data: expect.objectContaining({ status: 'DEACTIVATED' }),
      }),
    );
    expect(tx.like.update).toHaveBeenCalledWith({
      where: { id: BigInt(7) },
      data: { status: 'REJECTED', decidedAt: expect.any(Date) },
    });
    expect(tx.interactionLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        userId: BigInt(10),
        propertyId: BigInt(1),
        action: 'REJECT',
        result: 'REJECTED',
      }),
    });
    expect(tx.officialRequest.updateMany).toHaveBeenCalledWith({
      where: { propertyId: BigInt(1), status: 'ACTIVE' },
      data: { status: 'CLOSED' },
    });
    expect(result.status).toBe('DEACTIVATED');
    expect(result.id).toBe('1');
  });

  it('el inquilino no lo ve: REJECTED sin notificación y el Log es del landlord (BR13)', async () => {
    tx.like.findMany.mockResolvedValue([PENDING_LIKE]);
    tx.interactionLog.create.mockResolvedValue({});

    await service.deactivate('10', '1');

    expect(tx.notification.create).not.toHaveBeenCalled();
    // A nombre del landlord: no entra en myHistory del tenant.
    expect(tx.interactionLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ userId: BigInt(10) }),
    });
    expect(tx.like.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: 'REJECTED' }) }),
    );
  });

  it('el Match existente se conserva (no se toca ninguna fila de matches)', async () => {
    await service.deactivate('10', '1');

    expect(tx.match.create).not.toHaveBeenCalled();
    expect(tx.match.update).not.toHaveBeenCalled();
    expect(tx.match.delete).not.toHaveBeenCalled();
    expect(tx.match.deleteMany).not.toHaveBeenCalled();
  });

  it('un Lease ACTIVO bloquea la desactivación con 409 y no escribe nada', async () => {
    tx.lease.findFirst.mockResolvedValue({ id: BigInt(55), status: 'ACTIVE' });

    const error = await service.deactivate('10', '1').catch((caught) => caught);

    expect(error).toBeInstanceOf(HttpException);
    expect((error as HttpException).getStatus()).toBe(409);
    expect(((error as HttpException).getResponse() as { code: string }).code).toBe('LEASE_ACTIVE');
    expect(tx.property.update).not.toHaveBeenCalled();
    expect(tx.like.update).not.toHaveBeenCalled();
    expect(tx.officialRequest.updateMany).not.toHaveBeenCalled();
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
  });

  it('una propiedad ajena responde 404 uniforme (no 403) y no escribe', async () => {
    tx.property.findUnique.mockResolvedValue({ ...fullRow(1), landlordId: BigInt(99) });

    const error = await service.deactivate('10', '1').catch((caught) => caught);

    expect((error as HttpException).getStatus()).toBe(404);
    expect(((error as HttpException).getResponse() as { code: string }).code).toBe(
      'PROPERTY_NOT_FOUND',
    );
    expect(tx.property.update).not.toHaveBeenCalled();
  });

  it('una propiedad inexistente responde el mismo 404', async () => {
    tx.property.findUnique.mockResolvedValue(null);

    const error = await service.deactivate('10', '1').catch((caught) => caught);

    expect((error as HttpException).getStatus()).toBe(404);
    expect(tx.property.update).not.toHaveBeenCalled();
  });

  it('ya DEACTIVATED: idempotente, no repite rechazos ni cierres', async () => {
    tx.property.findUnique.mockResolvedValue({ ...fullRow(1), status: 'DEACTIVATED' });

    const result = await service.deactivate('10', '1');

    expect(result.status).toBe('DEACTIVATED');
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(tx.property.update).not.toHaveBeenCalled();
    expect(tx.like.findMany).not.toHaveBeenCalled();
    expect(tx.officialRequest.updateMany).not.toHaveBeenCalled();
  });

  it('rollback: si falla el cierre de solicitudes a la mitad, el error se propaga', async () => {
    tx.like.findMany.mockResolvedValue([PENDING_LIKE]);
    tx.interactionLog.create.mockResolvedValue({});
    tx.officialRequest.updateMany.mockRejectedValue(new Error('db down'));

    await expect(service.deactivate('10', '1')).rejects.toThrow('db down');

    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(tx.property.update).toHaveBeenCalled();
    expect(tx.like.update).toHaveBeenCalled();
    // Todo vivió dentro del callback de $transaction (Prisma hace rollback).
  });
});
