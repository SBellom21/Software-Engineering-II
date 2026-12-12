import { Body, Controller, Get, Put } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { UpdateRankingWeightsDto, UpdateRankingWeightsSchema } from '@arriendos/api-types';
import { ZodValidationPipe } from '../../common/Pipes/zod-validation.pipe';
import { AdminAuth } from '../auth/admin-auth.guard';
import { AuthenticatedUser, CurrentUser } from '../auth/auth.guard';
import { ScoringService } from './scoring.service';

@ApiTags('Admin Scoring & Weights')
@Controller('admin/ranking-weights')
@AdminAuth()
export class AdminScoringController {
  constructor(private readonly scoring: ScoringService) {}

  @Get()
  @ApiOperation({ summary: 'Obtiene los pesos activos de VisibilityScore' })
  getWeights() {
    return this.scoring.getActiveRankingWeights();
  }

  @Put()
  @ApiOperation({ summary: 'Actualiza los pesos de VisibilityScore en caliente (BR-22)' })
  updateWeights(
    @CurrentUser() admin: AuthenticatedUser,
    @Body(new ZodValidationPipe(UpdateRankingWeightsSchema)) dto: UpdateRankingWeightsDto,
  ) {
    return this.scoring.updateRankingWeights(admin.id, dto);
  }
}
