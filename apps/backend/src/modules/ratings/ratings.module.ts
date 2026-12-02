import { Module } from '@nestjs/common';
import { RatingsController } from './ratings.controller';
import { RatingsService } from './ratings.service';

/**
 * R5: calificaciones post-arriendo. Lo importan LeasesModule (rutas) e InteractionsModule (avg_stars).
 * Otros módulos que ordenen por VisibilityScore lo importan y usan getTenantSummaries/getPropertySummaries.
 */
@Module({
  controllers: [RatingsController],
  providers: [RatingsService],
  exports: [RatingsService],
})
export class RatingsModule {}
