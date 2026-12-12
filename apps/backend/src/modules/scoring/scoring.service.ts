import { HttpStatus, Injectable } from '@nestjs/common';
import {
  DomainErrorCode,
  TenantSurveyAnswers,
  UpdateRankingWeightsDto,
} from '@arriendos/api-types';
import { Prisma, SurveyTarget } from '@prisma/client';
import { DomainException } from '../../common/Exceptions/domain.exception';
import { PrismaService } from '../../common/prisma/prisma.service';
import {
  calculateTenantScore,
  DEFAULT_TENANT_WEIGHTS,
  TenantScoringWeights,
} from './domain/scoring.calculator';

@Injectable()
export class ScoringService {
  constructor(private readonly prisma: PrismaService) {}

  async submitTenantSurvey(tenantId: bigint, answers: TenantSurveyAnswers) {
    const activeModel = await this.prisma.scoringModel.findFirst({
      where: { target: SurveyTarget.TENANT, active: true },
      orderBy: { version: 'desc' },
    });

    if (!activeModel) {
      throw new DomainException(
        DomainErrorCode.INTERNAL_ERROR,
        'No existe un modelo de scoring activo para TENANT. Ejecuta el seed inicial.',
        HttpStatus.INTERNAL_SERVER_ERROR,
        'Configuración incompleta',
      );
    }

    const weights =
      (activeModel.weights as unknown as TenantScoringWeights | null) ?? DEFAULT_TENANT_WEIGHTS;
    const resultingScore = calculateTenantScore(answers, weights);

    const [surveyResponse] = await this.prisma.$transaction([
      this.prisma.surveyResponse.create({
        data: {
          target: SurveyTarget.TENANT,
          tenantId,
          scoringModelId: activeModel.id,
          answers: answers as unknown as Prisma.InputJsonValue,
          resultingScore,
        },
      }),
      this.prisma.user.update({
        where: { id: tenantId },
        data: { profileScore: resultingScore },
      }),
    ]);

    return {
      surveyResponseId: surveyResponse.id.toString(),
      profileScore: resultingScore,
      scoringModelVersion: activeModel.version,
      completedAt: surveyResponse.completedAt.toISOString(),
    };
  }

  async getActiveRankingWeights() {
    const row = await this.prisma.rankingWeight.findFirst({ where: { active: true } });
    return {
      id: row?.id.toString() ?? null,
      scoreWeight: row ? Number(row.scoreWeight) : 1,
      verifiedBonus: row ? Number(row.verifiedBonus) : 15,
      starsWeight: row ? Number(row.starsWeight) : 2,
      updatedAt: row?.updatedAt.toISOString() ?? null,
    };
  }

  async updateRankingWeights(adminId: bigint, dto: UpdateRankingWeightsDto) {
    const created = await this.prisma.$transaction(async (tx) => {
      await tx.rankingWeight.updateMany({
        where: { active: true },
        data: { active: false },
      });

      const next = await tx.rankingWeight.create({
        data: {
          scoreWeight: dto.scoreWeight,
          verifiedBonus: dto.verifiedBonus,
          starsWeight: dto.starsWeight,
          active: true,
          updatedBy: adminId,
        },
      });

      await tx.auditLog.create({
        data: {
          actorAdminId: adminId,
          action: 'UPDATE_RANKING_WEIGHTS',
          targetType: 'RANKING_WEIGHT',
          targetId: next.id,
        },
      });

      return next;
    });

    return {
      id: created.id.toString(),
      scoreWeight: Number(created.scoreWeight),
      verifiedBonus: Number(created.verifiedBonus),
      starsWeight: Number(created.starsWeight),
      updatedAt: created.updatedAt.toISOString(),
    };
  }
}
