import { HttpStatus, Injectable } from '@nestjs/common';
import {
  DomainErrorCode,
  MessagesQueryDto,
  SendMessageDto,
} from '@arriendos/api-types';
import { NotificationType, Prisma } from '@prisma/client';
import { DomainException } from '../../common/Exceptions/domain.exception';
import { PrismaService } from '../../common/prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';

@Injectable()
export class ChatService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) {}

  async assertParticipantAndLoadContext(userId: bigint, officialRequestId: bigint) {
    const request = await this.prisma.officialRequest.findUnique({
      where: { id: officialRequestId },
      include: {
        tenant: { select: { id: true, fullName: true, status: true, verified: true, anonymizedAt: true } },
        property: {
          select: {
            id: true,
            landlordId: true,
            verified: true,
            neighborhood: true,
            landlord: { select: { id: true, fullName: true, status: true, anonymizedAt: true } },
          },
        },
      },
    });

    if (!request) {
      throw new DomainException(
        DomainErrorCode.RESOURCE_NOT_FOUND,
        'La solicitud oficial no existe.',
        HttpStatus.NOT_FOUND,
        'Solicitud no encontrada',
      );
    }

    const isTenant = request.tenantId === userId;
    const isLandlord = request.property.landlordId === userId;

    if (!isTenant && !isLandlord) {
      throw new DomainException(
        DomainErrorCode.AUTH_FORBIDDEN_ROLE,
        'No haces parte de esta conversación.',
        HttpStatus.FORBIDDEN,
        'Acceso denegado',
      );
    }

    if (request.status !== 'ACTIVE') {
      throw new DomainException(
        DomainErrorCode.OFFICIAL_REQUEST_NOT_ACTIVE,
        'La solicitud oficial está cerrada.',
        HttpStatus.CONFLICT,
        'Conversación cerrada',
      );
    }

    if (
      request.tenant.status !== 'ACTIVE' ||
      request.tenant.anonymizedAt !== null ||
      request.property.landlord.status !== 'ACTIVE' ||
      request.property.landlord.anonymizedAt !== null
    ) {
      throw new DomainException(
        DomainErrorCode.BR_21_ACCOUNT_SUSPENDED,
        'Una de las cuentas participantes está suspendida o inactiva.',
        HttpStatus.FORBIDDEN,
        'Cuenta no activa',
      );
    }

    // BR-15: Aviso legal si alguna de las dos partes (inquilino o inmueble) no está verificada
    const showDisclaimer = !(request.tenant.verified && request.property.verified);
    const recipientId = isTenant ? request.property.landlordId : request.tenantId;
    const senderName = isTenant ? request.tenant.fullName : request.property.landlord.fullName;

    return { request, showDisclaimer, recipientId, senderName };
  }

  async listMessages(userId: bigint, officialRequestId: bigint, query: MessagesQueryDto) {
    const { showDisclaimer } = await this.assertParticipantAndLoadContext(
      userId,
      officialRequestId,
    );

    const cursorId = query.cursor ? BigInt(query.cursor) : undefined;
    const rows = await this.prisma.message.findMany({
      where: {
        officialRequestId,
        ...(cursorId ? { id: { lt: cursorId } } : {}),
      },
      orderBy: [{ sentAt: 'desc' }, { id: 'desc' }],
      take: query.limit + 1,
    });

    const hasMore = rows.length > query.limit;
    const page = hasMore ? rows.slice(0, query.limit) : rows;
    const nextCursor = hasMore ? page[page.length - 1]!.id.toString() : null;

    return {
      showDisclaimer,
      nextCursor,
      items: page.reverse().map((m) => ({
        id: m.id.toString(),
        officialRequestId: m.officialRequestId.toString(),
        senderId: m.senderId.toString(),
        clientMsgId: m.clientMsgId,
        body: m.body,
        showDisclaimer: m.showDisclaimer,
        sentAt: m.sentAt.toISOString(),
      })),
    };
  }

  async sendMessage(userId: bigint, officialRequestId: bigint, dto: SendMessageDto) {
    const { showDisclaimer, recipientId, senderName } =
      await this.assertParticipantAndLoadContext(userId, officialRequestId);

    if (dto.clientMsgId) {
      const existing = await this.prisma.message.findFirst({
        where: {
          officialRequestId,
          senderId: userId,
          clientMsgId: dto.clientMsgId,
        },
      });
      if (existing) {
        return this.toMessageView(existing);
      }
    }

    let message;
    try {
      message = await this.prisma.message.create({
        data: {
          officialRequestId,
          senderId: userId,
          clientMsgId: dto.clientMsgId ?? null,
          body: dto.body,
          showDisclaimer,
        },
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002' &&
        dto.clientMsgId
      ) {
        const existing = await this.prisma.message.findFirstOrThrow({
          where: { officialRequestId, senderId: userId, clientMsgId: dto.clientMsgId },
        });
        return this.toMessageView(existing);
      }
      throw error;
    }

    await this.notifications
      .notifyUser({
        userId: recipientId,
        type: NotificationType.NEW_MESSAGE,
        title: `Nuevo mensaje de ${senderName}`,
        content: dto.body.slice(0, 120),
      })
      .catch(() => undefined);

    return this.toMessageView(message);
  }

  private toMessageView(m: {
    id: bigint;
    officialRequestId: bigint;
    senderId: bigint;
    clientMsgId: string | null;
    body: string;
    showDisclaimer: boolean;
    sentAt: Date;
  }) {
    return {
      id: m.id.toString(),
      officialRequestId: m.officialRequestId.toString(),
      senderId: m.senderId.toString(),
      clientMsgId: m.clientMsgId,
      body: m.body,
      showDisclaimer: m.showDisclaimer,
      sentAt: m.sentAt.toISOString(),
    };
  }
}
