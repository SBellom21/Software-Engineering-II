import { Module } from '@nestjs/common';
import { ScheduleModule } from '@nestjs/schedule';
import { GmailWorker } from './gmail.worker';
import { VerificationController } from './verification.controller';
import { VerificationService } from './verification.service';

/** R3: solicitudes de verificación, worker de Gmail cada 60 s, bóveda KYC y alerta del día 6. */
@Module({
  imports: [ScheduleModule.forRoot()],
  controllers: [VerificationController],
  providers: [VerificationService, GmailWorker],
  exports: [GmailWorker],
})
export class VerificationModule {}
