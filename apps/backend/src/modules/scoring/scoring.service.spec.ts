import { SurveyTarget } from '@prisma/client';
import { DomainException } from '../../common/Exceptions/domain.exception';
import { PrismaService } from '../../common/prisma/prisma.service';
import { DEFAULT_TENANT_WEIGHTS } from './domain/scoring.calculator';
import { ScoringService } from './scoring.service';

describe('ScoringService', () => {
  it('calcula el puntaje del arrendatario y actualiza users.profile_score en transacción', async () => {
    const updateMock = jest.fn().mockResolvedValue({ id: 1n, profileScore: 100 });
    const createMock = jest.fn().mockResolvedValue({
      id: 10n,
      resultingScore: 100,
      completedAt: new Date('2026-12-01T00:00:00.000Z'),
    });

    const prisma = {
      scoringModel: {
        findFirst: jest.fn().mockResolvedValue({
          id: 1n,
          target: SurveyTarget.TENANT,
          version: 1,
          weights: DEFAULT_TENANT_WEIGHTS,
        }),
      },
      surveyResponse: { create: createMock },
      user: { update: updateMock },
      $transaction: jest.fn(async (ops: Promise<unknown>[]) => Promise.all(ops)),
    } as unknown as PrismaService;

    const service = new ScoringService(prisma);
    const result = await service.submitTenantSurvey(1n, {
      incomeToRentRatio: 'GE_3X',
      employmentStability: 'INDEFINITE_OR_PENSION',
      employmentTenure: 'GE_2Y',
      guarantorSupport: 'REAL_ESTATE_OR_POLICY',
      rentalHistory: 'GE_2_REFS',
    });

    expect(result.profileScore).toBe(100);
    expect(result.scoringModelVersion).toBe(1);
    expect(updateMock).toHaveBeenCalledWith({
      where: { id: 1n },
      data: { profileScore: 100 },
    });
  });

  it('lanza DomainException si no hay ScoringModel activo', async () => {
    const prisma = {
      scoringModel: { findFirst: jest.fn().mockResolvedValue(null) },
    } as unknown as PrismaService;

    const service = new ScoringService(prisma);
    await expect(
      service.submitTenantSurvey(1n, {
        incomeToRentRatio: 'GE_3X',
        employmentStability: 'INDEFINITE_OR_PENSION',
        employmentTenure: 'GE_2Y',
        guarantorSupport: 'REAL_ESTATE_OR_POLICY',
        rentalHistory: 'GE_2_REFS',
      }),
    ).rejects.toBeInstanceOf(DomainException);
  });
});
