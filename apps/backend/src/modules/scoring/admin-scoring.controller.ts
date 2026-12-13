import { Body, Controller, Get, HttpStatus, Param, Put } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  DomainErrorCode,
  UpdateRankingWeightsDto,
  UpdateRankingWeightsSchema,
  UpdateScoringModelDto,
  UpdateScoringModelSchema,
} from '@arriendos/api-types';
import { SurveyTarget } from '@prisma/client';
import { DomainException } from '../../common/Exceptions/domain.exception';
import { ZodValidationPipe } from '../../common/Pipes/zod-validation.pipe';
import { AdminAuth } from '../auth/admin-auth.guard';
import { AuthenticatedUser, CurrentUser } from '../auth/auth.guard';
import { ScoringService } from './scoring.service';

@ApiTags('Admin Scoring & Weights')
@Controller('admin')
@AdminAuth()
export class AdminScoringController {
  constructor(private readonly scoring: ScoringService) {}

  @Get('ranking-weights')
  @ApiOperation({ summary: 'Obtiene los pesos activos de VisibilityScore' })
  getWeights() {
    return this.scoring.getActiveRankingWeights();
  }

  @Put('ranking-weights')
  @ApiOperation({ summary: 'Actualiza los pesos de VisibilityScore en caliente (BR-22)' })
  updateWeights(
    @CurrentUser() admin: AuthenticatedUser,
    @Body(new ZodValidationPipe(UpdateRankingWeightsSchema)) dto: UpdateRankingWeightsDto,
  ) {
    return this.scoring.updateRankingWeights(admin.id, dto);
  }

  @Get('scoring-models')
  @ApiOperation({ summary: 'Lista los modelos de cuestionario activos (TENANT y PROPERTY)' })
  getScoringModels() {
    return this.scoring.getActiveScoringModels();
  }

  @Put('scoring-models/:target')
  @ApiOperation({ summary: 'Crea nueva versión activa de ScoringModel (TENANT o PROPERTY)' })
  updateScoringModel(
    @CurrentUser() admin: AuthenticatedUser,
    @Param('target') target: string,
    @Body(new ZodValidationPipe(UpdateScoringModelSchema)) dto: UpdateScoringModelDto,
  ) {
    if (target !== SurveyTarget.TENANT && target !== SurveyTarget.PROPERTY) {
      throw new DomainException(
        DomainErrorCode.VALIDATION_ERROR,
        'target debe ser TENANT o PROPERTY.',
        HttpStatus.BAD_REQUEST,
        'Target inválido',
      );
    }
    return this.scoring.updateScoringModel(admin.id, target, dto);
  }
}
