import { Module } from '@nestjs/common';
import { RatingsModule } from '../ratings/ratings.module';
import { LeasesController } from './leases.controller';
import { LeasesService } from './leases.service';

/** R5: arriendos. Importa RatingsModule para montar sus rutas sin tocar AppModule. */
@Module({
  imports: [RatingsModule],
  controllers: [LeasesController],
  providers: [LeasesService],
  exports: [LeasesService, RatingsModule],
})
export class LeasesModule {}
