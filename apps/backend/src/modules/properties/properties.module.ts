import { Module } from '@nestjs/common';
import { AuthModule } from '../auth';
import { LandlordPropertiesController } from './landlord-properties.controller';
import { PropertiesController } from './properties.controller';
import { PropertiesService } from './properties.service';

@Module({
  // AuthModule solo para JwtAuthGuard/RolesGuard de LandlordPropertiesController;
  // el swipe-feed de PropertiesController sigue con XUserIdGuard.
  imports: [AuthModule],
  controllers: [PropertiesController, LandlordPropertiesController],
  providers: [PropertiesService],
})
export class PropertiesModule {}
