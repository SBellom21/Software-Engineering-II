import { GetObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { Body, Controller, Get, HttpStatus, Param, Post, Req } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  DomainErrorCode,
  ReauthorizeGmailDto,
  ReauthorizeGmailSchema,
  ReviewVerificationDto,
  ReviewVerificationSchema,
} from '@arriendos/api-types';
import { NotificationType } from '@prisma/client';
import { createHash } from 'crypto';
import { Request } from 'express';
import { DomainException } from '../../common/Exceptions/domain.exception';
import { ZodValidationPipe } from '../../common/Pipes/zod-validation.pipe';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AdminAuth } from '../auth/admin-auth.guard';
import { AuthenticatedUser, CurrentUser } from '../auth/auth.guard';
import { NotificationsService } from '../notifications/notifications.service';
import { GmailWorker } from './gmail.worker';
import { OPEN_STATUSES } from './verification.service';

function parseBigIntId(raw: string): bigint {
  if (!/^[1-9]\d{0,17}$/.test(raw)) {
    throw new DomainException(
      DomainErrorCode.VALIDATION_ERROR,
      'El id debe ser un entero positivo.',
      HttpStatus.BAD_REQUEST,
      'Id inválido',
    );
  }
  return BigInt(raw);
}

@ApiTags('Admin Verifications')
@Controller('admin')
@AdminAuth()
export class AdminVerificationsController {
  private readonly bucket = process.env.S3_BUCKET_KYC || 'arriendos-kyc-vault';
  private readonly s3 = new S3Client({
    region: process.env.S3_REGION || 'auto',
    endpoint: process.env.S3_ENDPOINT || 'http://localhost:9000',
    forcePathStyle: true,
    credentials: {
      accessKeyId: process.env.S3_ACCESS_KEY_ID ?? 'minioadmin',
      secretAccessKey: process.env.S3_SECRET_ACCESS_KEY ?? 'minioadmin123',
    },
  });

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    private readonly gmailWorker: GmailWorker,
  ) {}

  @Get('verifications')
  @ApiOperation({ summary: 'Cola FIFO de solicitudes de verificación pendientes' })
  async listQueue() {
    const rows = await this.prisma.verificationRequest.findMany({
      where: { status: { in: [...OPEN_STATUSES] } },
      orderBy: [{ submittedAt: 'asc' }, { id: 'asc' }],
      include: {
        requester: { select: { id: true, fullName: true, email: true, role: true } },
        property: { select: { id: true, neighborhood: true, address: true } },
        documents: {
          select: { id: true, fileName: true, mimeType: true, sha256Hash: true, uploadedAt: true },
        },
      },
    });

    return {
      items: rows.map((r) => ({
        id: r.id.toString(),
        ticketCode: r.ticketCode,
        target: r.target,
        status: r.status,
        submittedAt: r.submittedAt.toISOString(),
        requester: { ...r.requester, id: r.requester.id.toString() },
        property: r.property ? { ...r.property, id: r.property.id.toString() } : null,
        documents: r.documents.map((d) => ({
          id: d.id.toString(),
          fileName: d.fileName,
          mimeType: d.mimeType,
          sha256Hash: d.sha256Hash,
          uploadedAt: d.uploadedAt.toISOString(),
        })),
      })),
    };
  }

  @Get('verifications/:id/documents/:docId/url')
  @ApiOperation({ summary: 'Genera URL temporal (60s) para ver documento KYC y registra audit_log' })
  async getDocumentUrl(
    @CurrentUser() admin: AuthenticatedUser,
    @Param('id') id: string,
    @Param('docId') docId: string,
    @Req() req: Request,
  ) {
    const requestId = parseBigIntId(id);
    const documentId = parseBigIntId(docId);

    const doc = await this.prisma.verificationDocument.findFirst({
      where: { id: documentId, verificationRequestId: requestId },
    });
    if (!doc) {
      throw new DomainException(
        DomainErrorCode.RESOURCE_NOT_FOUND,
        'El documento solicitado no existe.',
        HttpStatus.NOT_FOUND,
        'Documento no encontrado',
      );
    }

    const ipHash = createHash('sha256').update(req.ip ?? 'unknown').digest('hex');
    await this.prisma.auditLog.create({
      data: {
        actorAdminId: admin.id,
        action: 'VIEW_KYC_DOCUMENT',
        targetType: 'VERIFICATION_DOCUMENT',
        targetId: doc.id,
        documentSha256: doc.sha256Hash,
        ipHash,
      },
    });

    const command = new GetObjectCommand({ Bucket: this.bucket, Key: doc.storageRef });
    const url = await getSignedUrl(this.s3, command, { expiresIn: 60 });
    return { url, expiresInSeconds: 60, mimeType: doc.mimeType, fileName: doc.fileName };
  }

  @Post('verifications/:id/review')
  @ApiOperation({ summary: 'Aprueba o rechaza solicitud KYC y actualiza verified + audit_logs' })
  async review(
    @CurrentUser() admin: AuthenticatedUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(ReviewVerificationSchema)) dto: ReviewVerificationDto,
    @Req() req: Request,
  ) {
    const requestId = parseBigIntId(id);
    const existing = await this.prisma.verificationRequest.findUnique({
      where: { id: requestId },
    });

    if (!existing) {
      throw new DomainException(
        DomainErrorCode.RESOURCE_NOT_FOUND,
        'La solicitud de verificación no existe.',
        HttpStatus.NOT_FOUND,
        'Solicitud no encontrada',
      );
    }

    if (!OPEN_STATUSES.includes(existing.status as (typeof OPEN_STATUSES)[number])) {
      throw new DomainException(
        DomainErrorCode.VALIDATION_ERROR,
        'Esta solicitud ya fue revisada.',
        HttpStatus.CONFLICT,
        'Solicitud ya cerrada',
      );
    }

    const ipHash = createHash('sha256').update(req.ip ?? 'unknown').digest('hex');

    await this.prisma.$transaction(async (tx) => {
      await tx.verificationRequest.update({
        where: { id: requestId },
        data: {
          status: dto.decision,
          reviewedBy: admin.id,
          reviewedAt: new Date(),
          rejectionReason: dto.decision === 'REJECTED' ? dto.rejectionReason : null,
        },
      });

      if (dto.decision === 'APPROVED') {
        if (existing.target === 'USER') {
          await tx.user.update({ where: { id: existing.requesterId }, data: { verified: true } });
        } else if (existing.propertyId) {
          await tx.property.update({
            where: { id: existing.propertyId },
            data: { verified: true },
          });
        }
      }

      await tx.auditLog.create({
        data: {
          actorAdminId: admin.id,
          action: `VERIFICATION_${dto.decision}`,
          targetType: 'VERIFICATION_REQUEST',
          targetId: requestId,
          ipHash,
        },
      });
    });

    await this.notifications
      .notifyUser({
        userId: existing.requesterId,
        type: NotificationType.VERIFICATION_RESULT,
        title: `Verificación ${dto.decision === 'APPROVED' ? 'aprobada' : 'rechazada'}`,
        content:
          dto.decision === 'APPROVED'
            ? `Tu radicado ${existing.ticketCode} fue aprobado.`
            : `Tu radicado ${existing.ticketCode} fue rechazado: ${dto.rejectionReason}`,
      })
      .catch(() => undefined);

    return { id: existing.id.toString(), status: dto.decision };
  }

  @Post('integrations/gmail/reauthorize')
  @ApiOperation({ summary: 'Reautoriza el buzón Gmail OAuth desde mobile-admin y registra audit_log' })
  async reauthorizeGmail(
    @CurrentUser() admin: AuthenticatedUser,
    @Body(new ZodValidationPipe(ReauthorizeGmailSchema)) dto: ReauthorizeGmailDto,
    @Req() req: Request,
  ) {
    const res = await this.gmailWorker.reauthorize(dto);
    const ipHash = createHash('sha256').update(req.ip ?? 'unknown').digest('hex');
    await this.prisma.auditLog.create({
      data: {
        actorAdminId: admin.id,
        action: 'REAUTHORIZE_GMAIL_OAUTH',
        targetType: 'INTEGRATION',
        targetId: 0n,
        ipHash,
      },
    });
    return res;
  }
}
