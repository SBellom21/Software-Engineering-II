import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { TenantSurveyAnswers, TenantSurveyAnswersSchema } from '@arriendos/api-types';
import { UserRole } from '@prisma/client';
import { ZodValidationPipe } from '../../common/Pipes/zod-validation.pipe';
import { Auth, AuthenticatedUser, CurrentUser } from '../auth/auth.guard';
import { ScoringService } from './scoring.service';

@ApiTags('Scoring')
@Controller('tenant')
export class ScoringController {
  constructor(private readonly scoring: ScoringService) {}

  @Post('survey')
  @Auth(UserRole.TENANT)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'RF-02: Responde cuestionario de arrendatario (100 pts) y actualiza users.profile_score',
  })
  submitTenantSurvey(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(TenantSurveyAnswersSchema)) dto: TenantSurveyAnswers,
  ) {
    return this.scoring.submitTenantSurvey(user.id, dto);
  }
}
