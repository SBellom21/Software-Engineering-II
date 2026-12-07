import { Module } from '@nestjs/common';
import { AuthModule } from '../auth';
import { TenantSurveyController } from './tenant-survey.controller';
import { TenantSurveyService } from './tenant-survey.service';

@Module({
  // AuthModule para JwtAuthGuard/RolesGuard del cuestionario del inquilino.
  imports: [AuthModule],
  controllers: [TenantSurveyController],
  providers: [TenantSurveyService],
})
export class ScoringModule {}
