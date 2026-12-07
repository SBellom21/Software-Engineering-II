import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { TenantSurveyDto } from '@arriendos/api-types';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { calculateTenantScore } from './index';

@Injectable()
export class TenantSurveyService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * POST /tenant/survey (BR-19 / BR22): en UNA transacción calcula el
   * puntaje, crea el SurveyResponse (target TENANT) y deja el último
   * score en users.profile_score. Se puede responder de nuevo: cada
   * envío agrega un registro y los anteriores se conservan.
   */
  async submit(tenantId: string, answers: TenantSurveyDto): Promise<{ score: number }> {
    const id = BigInt(tenantId);

    return this.prisma.$transaction(async (tx) => {
      const model = await tx.scoringModel.findFirst({
        where: { target: 'TENANT', active: true },
      });
      if (!model) {
        throw new HttpException(
          {
            title: 'Configuración de scoring incompleta',
            detail: 'No hay un ScoringModel TENANT activo; ejecuta el seed de prisma.',
            code: 'SCORING_MODEL_MISSING',
          },
          HttpStatus.INTERNAL_SERVER_ERROR,
        );
      }

      const score = calculateTenantScore(answers);

      await tx.surveyResponse.create({
        data: {
          target: 'TENANT',
          tenantId: id,
          scoringModelId: model.id,
          answers: answers as Prisma.InputJsonObject,
          resultingScore: score,
        },
      });
      await tx.user.update({
        where: { id },
        data: { profileScore: score },
      });

      return { score };
    });
  }
}
