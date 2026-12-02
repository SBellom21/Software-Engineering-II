import { Module } from '@nestjs/common';
import { RatingsModule } from '../ratings/ratings.module';
import { OfficialRequestsController } from './official-requests.controller';
import { OfficialRequestsService } from './official-requests.service';
import { SwipeController } from './swipe.controller';
import { SwipeService } from './swipe.service';

/** R2 (solicitudes oficiales) y R4 (swipe e historial). RatingsModule aporta avg_stars para VisibilityScore. */
@Module({
  imports: [RatingsModule],
  controllers: [OfficialRequestsController, SwipeController],
  providers: [OfficialRequestsService, SwipeService],
  exports: [OfficialRequestsService],
})
export class InteractionsModule {}
