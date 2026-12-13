import { HttpStatus, Injectable } from '@nestjs/common';
import {
  DomainErrorCode,
  NotificationType as ApiNotificationType,
  RegisterPushTokenDto,
} from '@arriendos/api-types';
import { NotificationType } from '@prisma/client';
import Expo, { ExpoPushMessage } from 'expo-server-sdk';
import { DomainException } from '../../common/Exceptions/domain.exception';
import { PrismaService } from '../../common/prisma/prisma.service';

@Injectable()
export class NotificationsService {
  private readonly expo = new Expo({
    accessToken: process.env.EXPO_ACCESS_TOKEN || undefined,
  });

  constructor(private readonly prisma: PrismaService) {}

  async registerPushToken(userId: bigint, dto: RegisterPushTokenDto) {
    const saved = await this.prisma.userPushToken.upsert({
      where: { expoPushToken: dto.expoPushToken },
      update: { userId, platform: dto.platform },
      create: {
        userId,
        expoPushToken: dto.expoPushToken,
        platform: dto.platform,
      },
    });

    return {
      id: saved.id.toString(),
      platform: saved.platform,
      expoPushToken: saved.expoPushToken,
    };
  }

  async listForUser(userId: bigint, limit = 50) {
    const items = await this.prisma.notification.findMany({
      where: { userId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit,
    });

    return {
      items: items.map((n) => ({
        id: n.id.toString(),
        type: n.type,
        content: n.content,
        isRead: n.isRead,
        createdAt: n.createdAt.toISOString(),
      })),
    };
  }

  async markAsRead(userId: bigint, notificationId: bigint) {
    const existing = await this.prisma.notification.findUnique({
      where: { id: notificationId },
    });

    if (!existing || existing.userId !== userId) {
      throw new DomainException(
        DomainErrorCode.RESOURCE_NOT_FOUND,
        'La notificación no existe.',
        HttpStatus.NOT_FOUND,
        'Notificación no encontrada',
      );
    }

    const updated = await this.prisma.notification.update({
      where: { id: notificationId },
      data: { isRead: true },
    });

    return {
      id: updated.id.toString(),
      isRead: updated.isRead,
    };
  }

  async notifyUser(params: {
    userId: bigint;
    type: ApiNotificationType | NotificationType;
    title: string;
    content: string;
  }) {
    const notification = await this.prisma.notification.create({
      data: {
        userId: params.userId,
        type: params.type as NotificationType,
        content: params.content,
      },
    });

    const tokens = await this.prisma.userPushToken.findMany({
      where: { userId: params.userId },
      select: { expoPushToken: true },
    });

    const messages: ExpoPushMessage[] = tokens
      .filter((t) => Expo.isExpoPushToken(t.expoPushToken))
      .map((t) => ({
        to: t.expoPushToken,
        sound: 'default',
        title: params.title,
        body: params.content,
        data: { notificationId: notification.id.toString(), type: params.type },
      }));

    if (messages.length > 0) {
      const chunks = this.expo.chunkPushNotifications(messages);
      for (const chunk of chunks) {
        await this.expo.sendPushNotificationsAsync(chunk).catch(() => undefined);
      }
    }

    return notification;
  }
}