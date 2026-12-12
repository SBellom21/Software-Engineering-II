import { Module } from '@nestjs/common';
import { AdminScoringController } from './admin-scoring.controller';
import { ScoringController } from './scoring.controller';
import { ScoringService } from './scoring.service';

@Module({
  controllers: [ScoringController, AdminScoringController],
  providers: [ScoringService],
  exports: [ScoringService],
})
export class ScoringModule {}
