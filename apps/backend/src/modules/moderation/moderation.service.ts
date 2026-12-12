import { HttpStatus, Injectable } from '@nestjs/common';
import {
  CreateReportDto,
  DomainErrorCode,
  ModerateUserDto,
} from '@arriendos/api-types';
import { AccountStatus, NotificationType, ReportStatus } from '@prisma/client';
import { createHash } from 'crypto';
import { DomainException } from '../../common/Exceptions/domain.exception';
import { PrismaService } from '../../common/prisma/prisma.service';
import { ChatGateway } from '../chat/chat.gateway';
import { NotificationsService } from '../notifications/notifications.service';

@Injectable()
export class ModerationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    private readonly chatGateway: ChatGateway,
  ) {}

  async createReport(reporterId: bigint, dto: CreateReportDto) {
    const reportedId = BigInt(dto.reportedId);
    if (reporterId === reportedId) {
      throw new DomainException(
        DomainErrorCode.BR_33_SELF_INTERACTION_FORBIDDEN,
        'No puedes reportarte a ti mismo.',
        HttpStatus.BAD_REQUEST,
        'Reporte inválido',
      );
    }

    const reported = await this.prisma.user.findUnique({
      where: { id: reportedId },
      select: { id: true, anonymizedAt: true },
    });
    if (!reported || reported.anonymizedAt) {
      throw new DomainException(
        DomainErrorCode.RESOURCE_NOT_FOUND,
        'La cuenta reportada no existe.',
        HttpStatus.NOT_FOUND,
        'Usuario no encontrado',
      );
    }

    const created = await this.prisma.report.create({
      data: {
        reporterId,
        reportedId,
        reason: dto.reason,
        status: ReportStatus.OPEN,
      },
    });

    return {
      id: created.id.toString(),
      reportedId: created.reportedId.toString(),
      status: created.status,
      createdAt: created.createdAt.toISOString(),
    };
  }

  async listReports() {
    const reports = await this.prisma.report.findMany({
      orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
      take: 100,
      include: {
        reporter: { select: { id: true, fullName: true, email: true } },
        reported: { select: { id: true, fullName: true, email: true, role: true, status: true } },
      },
    });

    return {
      items: reports.map((r) => ({
        id: r.id.toString(),
        reason: r.reason,
        status: r.status,
        createdAt: r.createdAt.toISOString(),
        resolvedAt: r.resolvedAt?.toISOString() ?? null,
        reporter: { ...r.reporter, id: r.reporter.id.toString() },
        reported: { ...r.reported, id: r.reported.id.toString() },
      })),
    };
  }

  async moderateUser(
    adminId: bigint,
    targetUserId: bigint,
    dto: ModerateUserDto,
    ip: string,
  ) {
    const target = await this.prisma.user.findUnique({ where: { id: targetUserId } });
    if (!target || target.anonymizedAt) {
      throw new DomainException(
        DomainErrorCode.RESOURCE_NOT_FOUND,
        'El usuario no existe.',
        HttpStatus.NOT_FOUND,
        'Usuario no encontrado',
      );
    }

    const now = new Date();
    const ipHash = createHash('sha256').update(ip || 'unknown').digest('hex');

    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: targetUserId },
        data: {
          status: dto.status as AccountStatus,
          ...(dto.status !== 'ACTIVE' ? { tokenVersion: { increment: 1 } } : {}),
        },
      }),
      ...(dto.status !== 'ACTIVE'
        ? [
            this.prisma.refreshToken.updateMany({
              where: { userId: targetUserId, revokedAt: null },
              data: { revokedAt: now },
            }),
            this.prisma.report.updateMany({
              where: { reportedId: targetUserId, status: ReportStatus.OPEN },
              data: { status: ReportStatus.RESOLVED, handledBy: adminId, resolvedAt: now },
            }),
          ]
        : []),
      this.prisma.auditLog.create({
        data: {
          actorAdminId: adminId,
          action: `MODERATE_USER_${dto.status}`,
          targetType: 'USER',
          targetId: targetUserId,
          ipHash,
        },
      }),
    ]);

    if (dto.status !== 'ACTIVE') {
      this.chatGateway.emitAccountRevoked(targetUserId, dto.reason);
      await this.notifications
        .notifyUser({
          userId: targetUserId,
          type: NotificationType.SUSPENSION,
          title: 'Estado de cuenta actualizado',
          content: `Tu cuenta pasó a ${dto.status}: ${dto.reason}`,
        })
        .catch(() => undefined);
    }

    return {
      userId: targetUserId.toString(),
      status: dto.status,
      reason: dto.reason,
    };
  }
}
