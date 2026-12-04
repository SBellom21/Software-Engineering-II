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

const basePublish: CreatePropertyDto & { landlordId: string } = {
  landlordId: '10',
  type: PropertyType.APARTMENT,
  address: 'Calle 1 #2-3',
  neighborhood: 'Chapinero',
  price: 1_000_000,
  bedrooms: 2,
  bathrooms: 2,
  rules: [{ ruleType: 'PETS', value: 'PERMITIDOS' }],
  questionnaire,
};

function createPrismaMock() {
  const tx = {
    scoringModel: { findFirst: jest.fn() },
    property: { create: jest.fn(), findUniqueOrThrow: jest.fn(), findMany: jest.fn() },
    propertyRule: { createMany: jest.fn() },
    propertyPhoto: { createMany: jest.fn() },
    surveyResponse: { create: jest.fn() },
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
    rules: [{ ruleType: 'PETS' as const, value: 'PERMITIDOS' }],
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
        expect.objectContaining({ ruleType: 'PETS', value: 'PERMITIDOS' }),
      ],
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
});
