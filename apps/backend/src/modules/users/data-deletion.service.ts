import { DeleteObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { DataDeletionRequestDto, DomainErrorCode } from '@arriendos/api-types';
import { LeaseStatus } from '@prisma/client';
import { DomainException } from '../../common/Exceptions/domain.exception';
import { PrismaService } from '../../common/prisma/prisma.service';

const FORTY_EIGHT_HOURS_MS = 48 * 3600 * 1000;

@Injectable()
export class DataDeletionService {
  private readonly logger = new Logger(DataDeletionService.name);
  private readonly photosBucket = process.env.S3_BUCKET_PHOTOS || 'arriendos-photos-cdn';
  private readonly kycBucket = process.env.S3_BUCKET_KYC || 'arriendos-kyc-vault';
  private readonly s3 = new S3Client({
    region: process.env.S3_REGION || 'auto',
    endpoint: process.env.S3_ENDPOINT || 'http://localhost:9000',
    forcePathStyle: true,
    credentials: {
      accessKeyId: process.env.S3_ACCESS_KEY_ID ?? 'minioadmin',
      secretAccessKey: process.env.S3_SECRET_ACCESS_KEY ?? 'minioadmin123',
    },
  });

  constructor(private readonly prisma: PrismaService) {}

  async requestDeletion(userId: bigint, dto: DataDeletionRequestDto) {
    const activeLease = await this.prisma.lease.findFirst({
      where: {
        status: LeaseStatus.ACTIVE,
        OR: [{ tenantId: userId }, { property: { landlordId: userId } }],
      },
      select: { id: true },
    });

    if (activeLease) {
      throw new DomainException(
        DomainErrorCode.DATA_DELETION_BLOCKED_BY_LEASE,
        'No puedes eliminar tus datos mientras tengas un contrato de arriendo ACTIVE.',
        HttpStatus.CONFLICT,
        'Obligación contractual vigente',
      );
    }

    const existing = await this.prisma.dataDeletionRequest.findFirst({
      where: { userId, status: 'PENDING' },
    });
    if (existing) {
      return {
        id: existing.id.toString(),
        status: existing.status,
        requestedAt: existing.requestedAt.toISOString(),
        deadlineAt: existing.deadlineAt.toISOString(),
      };
    }

    const deadlineAt = new Date(Date.now() + FORTY_EIGHT_HOURS_MS);
    const created = await this.prisma.dataDeletionRequest.create({
      data: {
        userId,
        status: 'PENDING',
        reason: dto.reason ?? null,
        deadlineAt,
      },
    });

    return {
      id: created.id.toString(),
      status: created.status,
      requestedAt: created.requestedAt.toISOString(),
      deadlineAt: created.deadlineAt.toISOString(),
    };
  }

  @Cron(CronExpression.EVERY_HOUR)
  async processPendingDeletions(): Promise<void> {
    const pending = await this.prisma.dataDeletionRequest.findMany({
      where: { status: 'PENDING' },
      orderBy: { deadlineAt: 'asc' },
      take: 25,
    });

    for (const req of pending) {
      try {
        await this.executeDeletion(req.id, req.userId);
      } catch (error) {
        this.logger.warn(`Error ejecutando borrado ${req.id}: ${(error as Error).message}`);
      }
    }
  }

  async executeDeletion(requestId: bigint, userId: bigint): Promise<void> {
    const activeLease = await this.prisma.lease.findFirst({
      where: {
        status: LeaseStatus.ACTIVE,
        OR: [{ tenantId: userId }, { property: { landlordId: userId } }],
      },
      select: { id: true },
    });

    if (activeLease) {
      await this.prisma.dataDeletionRequest.update({
        where: { id: requestId },
        data: { status: 'BLOCKED_BY_LEGAL_DUTY' },
      });
      return;
    }

    const [kycDocs, photos] = await Promise.all([
      this.prisma.verificationDocument.findMany({
        where: { verificationRequest: { requesterId: userId } },
        select: { storageRef: true },
      }),
      this.prisma.propertyPhoto.findMany({
        where: { property: { landlordId: userId } },
        select: { storageRef: true },
      }),
    ]);

    for (const doc of kycDocs) {
      await this.s3
        .send(new DeleteObjectCommand({ Bucket: this.kycBucket, Key: doc.storageRef }))
        .catch(() => undefined);
    }
    for (const photo of photos) {
      await this.s3
        .send(new DeleteObjectCommand({ Bucket: this.photosBucket, Key: photo.storageRef }))
        .catch(() => undefined);
    }

    const now = new Date();
    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: userId },
        data: {
          email: `deleted-${userId.toString()}@anonymized.local`,
          fullName: 'Usuario Anonimizado',
          passwordHash: null,
          googleId: null,
          contact: null,
          birthDate: null,
          mfaSecretEnc: null,
          verified: false,
          status: 'BLOCKED',
          tokenVersion: { increment: 1 },
          anonymizedAt: now,
        },
      }),
      this.prisma.refreshToken.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: now },
      }),
      this.prisma.userPushToken.deleteMany({ where: { userId } }),
      this.prisma.dataDeletionRequest.update({
        where: { id: requestId },
        data: { status: 'COMPLETED', completedAt: now },
      }),
    ]);
  }
}
