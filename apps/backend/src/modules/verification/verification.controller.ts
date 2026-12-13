import { Body, Controller, Get, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  CreateVerificationRequestDto,
  CreateVerificationRequestSchema,
} from '@arriendos/api-types';
import { UserRole } from '@prisma/client';
import { z } from 'zod';
import { ZodValidationPipe } from '../../common/Pipes/zod-validation.pipe';
import { Auth, AuthenticatedUser, CurrentUser } from '../auth/auth.guard';
import { GmailWorker } from './gmail.worker';
import { VerificationService } from './verification.service';

const DevSimulateIngestSchema = z.object({
  ticketCode: z.string().regex(/^VER-\d{4}-\d{5}$/i),
  fileName: z.string().min(1).max(120),
  contentBase64: z.string().min(8),
});

@ApiTags('Verification')
@Controller()
export class VerificationController {
  constructor(
    private readonly service: VerificationService,
    private readonly gmailWorker: GmailWorker,
  ) {}

  @Post('users/me/verification-requests')
  @Auth(UserRole.TENANT, UserRole.LANDLORD)
  @ApiOperation({ summary: 'Crea solicitud de verificación y retorna radicado + enlace mailto:' })
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(CreateVerificationRequestSchema))
    dto: CreateVerificationRequestDto,
  ) {
    return this.service.create(user, dto);
  }

  @Get('users/me/verification-requests')
  @Auth(UserRole.TENANT, UserRole.LANDLORD)
  @ApiOperation({ summary: 'Lista las solicitudes de verificación del usuario autenticado' })
  listMine(@CurrentUser() user: AuthenticatedUser) {
    return this.service.listMine(user);
  }

  @Post('dev/verification-ingest')
  @Auth(UserRole.TENANT, UserRole.LANDLORD)
  @ApiOperation({ summary: 'Solo desarrollo: simula ingesta de adjunto por correo hacia MinIO' })
  simulateDev(
    @Body(new ZodValidationPipe(DevSimulateIngestSchema))
    dto: z.infer<typeof DevSimulateIngestSchema>,
  ) {
    return this.gmailWorker.simulateIngestForDev(dto.ticketCode, dto.fileName, dto.contentBase64);
  }
}
