import { HttpException } from '@nestjs/common';
import { TenantSurveyDto } from '@arriendos/api-types';
import { InteractionsService } from '../interactions/interactions.service';
import { TenantSurveyService } from './tenant-survey.service';

// 40 + 25 + 15 + 10 + 10 = 100 (máximo de la escala).
const maxSurvey: TenantSurveyDto = {
  monthlyIncome: 3_000_000,
  targetRent: 1_000_000,
  incomeStability: 'INDEFINITE_CONTRACT',
  employmentMonths: 30,
  guarantor: 'PROPERTY_OR_POLICY',
  rentalHistory: 'TWO_OR_MORE_VERIFIED',
};

// ratio 1.0 -> 0; OTHER 5; 0 meses 4; NONE 0; FIRST_TIME 3 = 12.
const minSurvey: TenantSurveyDto = {
  monthlyIncome: 1_000_000,
  targetRent: 1_000_000,
  incomeStability: 'OTHER',
  employmentMonths: 0,
  guarantor: 'NONE',
  rentalHistory: 'FIRST_TIME',
};

function createPrismaMock() {
  const userRow: Record<string, unknown> = {
    id: BigInt(9),
    role: 'TENANT',
    status: 'ACTIVE',
    profileScore: null,
    verified: false,
  };
  const entities = {
    scoringModel: { findFirst: jest.fn() },
    surveyResponse: { create: jest.fn() },
    user: {
      findUnique: jest.fn(),
      update: jest.fn(),
    },
    property: { findUnique: jest.fn() },
    like: { findUnique: jest.fn(), create: jest.fn() },
    interactionLog: { findFirst: jest.fn(), create: jest.fn() },
  };
  const prisma: any = { ...entities, $transaction: jest.fn() };
  prisma.$transaction.mockImplementation(async (arg: any) =>
    typeof arg === 'function' ? arg(entities) : Promise.all(arg),
  );
  entities.user.findUnique.mockImplementation(async () => ({ ...userRow }));
  entities.user.update.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => {
    Object.assign(userRow, data);
    return { ...userRow };
  });
  return { prisma, entities, userRow };
}

const ACTIVE_MODEL = { id: BigInt(5), target: 'TENANT', version: 1, active: true };

describe('scoring: TenantSurveyService.submit', () => {
  it('calcula el puntaje y guarda SurveyResponse + profile_score en una transacción', async () => {
    const { prisma, entities } = createPrismaMock();
    entities.scoringModel.findFirst.mockResolvedValue(ACTIVE_MODEL);
    entities.surveyResponse.create.mockResolvedValue({});
    entities.user.update.mockResolvedValue({});
    const service = new TenantSurveyService(prisma);

    const result = await service.submit('9', maxSurvey);

    expect(result).toEqual({ score: 100 });
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(entities.scoringModel.findFirst).toHaveBeenCalledWith({
      where: { target: 'TENANT', active: true },
    });
    expect(entities.surveyResponse.create).toHaveBeenCalledWith({
      data: {
        target: 'TENANT',
        tenantId: BigInt(9),
        scoringModelId: BigInt(5),
        answers: maxSurvey,
        resultingScore: 100,
      },
    });
    expect(entities.user.update).toHaveBeenCalledWith({
      where: { id: BigInt(9) },
      data: { profileScore: 100 },
    });
  });

  it('guarda el puntaje real de la escala (no siempre el máximo)', async () => {
    const { prisma, entities } = createPrismaMock();
    entities.scoringModel.findFirst.mockResolvedValue(ACTIVE_MODEL);
    entities.surveyResponse.create.mockResolvedValue({});
    entities.user.update.mockResolvedValue({});
    const service = new TenantSurveyService(prisma);

    await expect(service.submit('9', minSurvey)).resolves.toEqual({ score: 12 });
    expect(entities.user.update).toHaveBeenCalledWith({
      where: { id: BigInt(9) },
      data: { profileScore: 12 },
    });
  });

  it('atomicidad: si falla el SurveyResponse se propaga y profile_score no cambia', async () => {
    const { prisma, entities } = createPrismaMock();
    entities.scoringModel.findFirst.mockResolvedValue(ACTIVE_MODEL);
    entities.surveyResponse.create.mockRejectedValue(new Error('db down'));
    const service = new TenantSurveyService(prisma);

    await expect(service.submit('9', maxSurvey)).rejects.toThrow('db down');
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(entities.user.update).not.toHaveBeenCalled();
  });

  it('un segundo envío crea otro SurveyResponse y deja el último puntaje (BR22)', async () => {
    const { prisma, entities } = createPrismaMock();
    entities.scoringModel.findFirst.mockResolvedValue(ACTIVE_MODEL);
    entities.surveyResponse.create.mockResolvedValue({});
    entities.user.update.mockResolvedValue({});
    const service = new TenantSurveyService(prisma);

    await service.submit('9', maxSurvey);
    await service.submit('9', minSurvey);

    expect(entities.surveyResponse.create).toHaveBeenCalledTimes(2);
    expect(entities.user.update).toHaveBeenCalledTimes(2);
    expect(entities.user.update.mock.calls[0][0].data.profileScore).toBe(100);
    expect(entities.user.update.mock.calls[1][0].data.profileScore).toBe(12);
    expect(prisma.$transaction).toHaveBeenCalledTimes(2);
  });

  it('sin ScoringModel TENANT activo responde 500 claro y no escribe nada', async () => {
    const { prisma, entities } = createPrismaMock();
    entities.scoringModel.findFirst.mockResolvedValue(null);
    const service = new TenantSurveyService(prisma);

    try {
      await service.submit('9', maxSurvey);
      fail('esperaba HttpException');
    } catch (error) {
      expect(error).toBeInstanceOf(HttpException);
      expect((error as HttpException).getStatus()).toBe(500);
      expect((error as HttpException).getResponse()).toMatchObject({
        code: 'SCORING_MODEL_MISSING',
      });
    }
    expect(entities.surveyResponse.create).not.toHaveBeenCalled();
    expect(entities.user.update).not.toHaveBeenCalled();
  });

  describe('flujo: tras responder, el swipe RIGHT ya no falla por profileScore', () => {
    const swipeInput = {
      tenantId: '9',
      propertyId: '100',
      direction: 'RIGHT' as const,
      rulesConfirmed: true,
    };

    it('antes BR_46 (sin profileScore); después el like queda PENDING', async () => {
      const { prisma, entities, userRow } = createPrismaMock();
      entities.scoringModel.findFirst.mockResolvedValue(ACTIVE_MODEL);
      entities.surveyResponse.create.mockResolvedValue({});
      entities.property.findUnique.mockResolvedValue({
        id: BigInt(100),
        landlordId: BigInt(3),
        status: 'AVAILABLE',
        verified: false,
      });
      entities.like.findUnique.mockResolvedValue(null);
      entities.interactionLog.findFirst.mockResolvedValue(null);
      entities.like.create.mockResolvedValue({ id: BigInt(77), status: 'PENDING' });
      entities.interactionLog.create.mockResolvedValue({ createdAt: new Date('2026-01-01') });

      const surveyService = new TenantSurveyService(prisma);
      const interactions = new InteractionsService(prisma);

      expect(userRow.profileScore).toBeNull();
      await expect(interactions.swipe(swipeInput)).rejects.toMatchObject({
        response: expect.objectContaining({ code: 'BR_46_SURVEY_INCOMPLETE' }),
      });
      expect(entities.like.create).not.toHaveBeenCalled();

      await surveyService.submit('9', maxSurvey);
      expect(userRow.profileScore).toBe(100);

      await expect(interactions.swipe(swipeInput)).resolves.toMatchObject({
        direction: 'RIGHT',
        status: 'PENDING',
      });
      expect(entities.like.create).toHaveBeenCalledWith({
        data: { tenantId: BigInt(9), propertyId: BigInt(100), status: 'PENDING', rulesConfirmed: true },
      });
    });
  });
});
