import { Module } from '@nestjs/common';
import { NotificationsModule } from '../notifications/notifications.module';
import { InteractionsController } from './interactions.controller';
import { InteractionsService } from './interactions.service';
import { OfficialRequestsController } from './official-requests.controller';
import { OfficialRequestsService } from './official-requests.service';

@Module({
  imports: [NotificationsModule],
  controllers: [OfficialRequestsController, InteractionsController],
  providers: [OfficialRequestsService, InteractionsService],
  exports: [OfficialRequestsService, InteractionsService],
})
export class InteractionsModule {}
