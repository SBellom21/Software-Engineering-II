import { Body, Controller, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { TenantSurveyDto, TenantSurveySchema, UserRole } from '@arriendos/api-types';
import { JwtAuthGuard, Roles, RolesGuard } from '../auth';
import { AuthUser, CurrentUser, ZodValidationPipe } from '../interactions';
import { TenantSurveyService } from './tenant-survey.service';

@ApiTags('Tenant Survey')
@ApiBearerAuth()
@Controller('tenant/survey')
@UseGuards(JwtAuthGuard, RolesGuard)
export class TenantSurveyController {
  constructor(private readonly surveys: TenantSurveyService) {}

  @Post()
  @Roles(UserRole.TENANT)
  @ApiOperation({
    summary: 'Cuestionario del inquilino (BR-19): SurveyResponse + profile_score en una transacción',
  })
  submit(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(TenantSurveySchema)) body: TenantSurveyDto,
  ) {
    return this.surveys.submit(user.id, body);
  }
}
