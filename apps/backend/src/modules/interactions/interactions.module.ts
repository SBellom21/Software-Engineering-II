import { Module } from '@nestjs/common';
import { NotificationsModule } from '../notifications/notifications.module';
import { OfficialRequestsController } from './official-requests.controller';
import { OfficialRequestsService } from './official-requests.service';

@Module({
  imports: [NotificationsModule],
  controllers: [OfficialRequestsController],
  providers: [OfficialRequestsService],
  exports: [OfficialRequestsService],
})
export class InteractionsModule {}
