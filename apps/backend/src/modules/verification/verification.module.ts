import { Module } from '@nestjs/common';
import { ScheduleModule } from '@nestjs/schedule';
import { NotificationsModule } from '../notifications/notifications.module';
import { AdminVerificationsController } from './admin-verifications.controller';
import { GmailWorker } from './gmail.worker';
import { VerificationController } from './verification.controller';
import { VerificationService } from './verification.service';

@Module({
  imports: [ScheduleModule.forRoot(), NotificationsModule],
  controllers: [VerificationController, AdminVerificationsController],
  providers: [VerificationService, GmailWorker],
  exports: [VerificationService, GmailWorker],
})
export class VerificationModule {}

