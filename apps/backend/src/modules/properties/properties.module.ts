import { Module } from '@nestjs/common';
import { AuthModule } from '../auth';
import { LandlordPropertiesController } from './landlord-properties.controller';
import { PropertiesController } from './properties.controller';
import { PropertiesService } from './properties.service';

@Module({
  // AuthModule para JwtAuthGuard/RolesGuard de ambos controllers (publish,
  // listMine y swipe-feed).
  imports: [AuthModule],
  controllers: [PropertiesController, LandlordPropertiesController],
  providers: [PropertiesService],
})
export class PropertiesModule {}
