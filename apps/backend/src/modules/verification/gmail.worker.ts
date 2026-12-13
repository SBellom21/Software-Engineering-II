import { PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression, Interval } from '@nestjs/schedule';
import { DomainErrorCode } from '@arriendos/api-types';
import { NotificationType } from '@prisma/client';
import { createHash, randomUUID } from 'crypto';
import { OAuth2Client } from 'google-auth-library';
import { DomainException } from '../../common/Exceptions/domain.exception';
import { PrismaService } from '../../common/prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { OPEN_STATUSES } from './verification.service';

const GMAIL_API = 'https://gmail.googleapis.com/gmail/v1/users/me';
const MAX_BYTES = 15 * 1024 * 1024;
const DAY_MS = 24 * 3600 * 1000;

const FILE_TYPES = [
  { mimeType: 'application/pdf', extension: 'pdf', magic: '255044462d' },
  { mimeType: 'image/jpeg', extension: 'jpg', magic: 'ffd8ff' },
  { mimeType: 'image/png', extension: 'png', magic: '89504e470d0a1a0a' },
] as const;

interface GmailPart {
  filename?: string;
  body?: { attachmentId?: string; size?: number; data?: string };
  parts?: GmailPart[];
}

@Injectable()
export class GmailWorker {
  private readonly logger = new Logger(GmailWorker.name);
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

  private refreshToken = process.env.GMAIL_REFRESH_TOKEN || null;
  private authorizedAt = process.env.GMAIL_AUTHORIZED_AT
    ? new Date(process.env.GMAIL_AUTHORIZED_AT)
    : null;
  private day6AlertSent = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) {}

  @Interval(60_000)
  async pollInbox(): Promise<void> {
    if (!process.env.GMAIL_CLIENT_ID || !this.refreshToken) {
      return;
    }

    try {
      const token = await this.getAccessToken();
      const last = await this.prisma.gmailIngestedMessage.findFirst({
        orderBy: { id: 'desc' },
        select: { historyId: true },
      });

      const listRes = await fetch(`${GMAIL_API}/messages?maxResults=10&q=has:attachment`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!listRes.ok) return;

      const listData = (await listRes.json()) as { messages?: Array<{ id: string }> };
      for (const item of listData.messages ?? []) {
        const already = await this.prisma.gmailIngestedMessage.findUnique({
          where: { gmailMessageId: item.id },
        });
        if (already) continue;

        const msgRes = await fetch(`${GMAIL_API}/messages/${item.id}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!msgRes.ok) continue;

        const msg = (await msgRes.json()) as {
          id: string;
          historyId?: string;
          payload?: GmailPart & { headers?: Array<{ name: string; value: string }> };
        };

        const headers = msg.payload?.headers ?? [];
        const subject = headers.find((h) => h.name.toLowerCase() === 'subject')?.value ?? '';
        const from = headers.find((h) => h.name.toLowerCase() === 'from')?.value ?? '';
        const ticketMatch = subject.match(/VER-\d{4}-\d{5}/i);
        const ticketCode = ticketMatch?.[0]?.toUpperCase() ?? null;

        const request = ticketCode
          ? await this.prisma.verificationRequest.findFirst({
              where: { ticketCode, status: { in: [...OPEN_STATUSES] } },
            })
          : null;

        await this.prisma.gmailIngestedMessage.create({
          data: {
            gmailMessageId: msg.id,
            historyId: msg.historyId ?? last?.historyId ?? '0',
            senderEmail: from.slice(0, 255),
            matchedRequestId: request?.id ?? null,
          },
        });

        if (!request) continue;

        const parts = this.flattenParts(msg.payload);
        for (const part of parts) {
          if (!part.filename || !part.body?.attachmentId) continue;
          const attRes = await fetch(
            `${GMAIL_API}/messages/${msg.id}/attachments/${part.body.attachmentId}`,
            { headers: { Authorization: `Bearer ${token}` } },
          );
          if (!attRes.ok) continue;
          const att = (await attRes.json()) as { data?: string };
          if (!att.data) continue;
          const buffer = Buffer.from(att.data, 'base64url');
          await this.storeDocument(request.id, part.filename, buffer);
        }
      }
    } catch (error) {
      this.logger.warn(`Error en pollInbox Gmail: ${(error as Error).message}`);
    }
  }

  /** Simulador exclusivo de desarrollo para probar KYC en MinIO sin Google Cloud. */
  async simulateIngestForDev(ticketCode: string, fileName: string, contentBase64: string) {
    if (process.env.NODE_ENV === 'production') {
      throw new DomainException(
        DomainErrorCode.AUTH_FORBIDDEN_ROLE,
        'El simulador solo está habilitado en desarrollo.',
        HttpStatus.FORBIDDEN,
        'No permitido en producción',
      );
    }

    const request = await this.prisma.verificationRequest.findFirst({
      where: { ticketCode: ticketCode.toUpperCase(), status: { in: [...OPEN_STATUSES] } },
    });
    if (!request) {
      throw new DomainException(
        DomainErrorCode.RESOURCE_NOT_FOUND,
        `No existe una solicitud abierta con radicado ${ticketCode}.`,
        HttpStatus.NOT_FOUND,
        'Radicado no encontrado',
      );
    }

    const buffer = Buffer.from(contentBase64, 'base64');
    const doc = await this.storeDocument(request.id, fileName, buffer);
    await this.prisma.gmailIngestedMessage.create({
      data: {
        gmailMessageId: `dev-sim-${randomUUID()}`,
        historyId: 'dev-0',
        senderEmail: 'dev-simulator@local',
        matchedRequestId: request.id,
      },
    });

    return doc;
  }

  @Cron(CronExpression.EVERY_HOUR)
  async checkTokenExpiry(): Promise<void> {
    if (!this.authorizedAt || this.day6AlertSent) return;
    if (Date.now() - this.authorizedAt.getTime() < 6 * DAY_MS) return;

    const admins = await this.prisma.user.findMany({
      where: { role: 'ADMIN', status: 'ACTIVE', anonymizedAt: null },
      select: { id: true },
    });

    for (const admin of admins) {
      await this.notifications
        .notifyUser({
          userId: admin.id,
          type: NotificationType.VERIFICATION_RESULT,
          title: 'Renovar autorización Gmail KYC',
          content: 'El token OAuth de Gmail cumple 6 días. Reconecta el buzón desde mobile-admin.',
        })
        .catch(() => undefined);
    }
    this.day6AlertSent = true;
  }

  private async storeDocument(requestId: bigint, fileName: string, buffer: Buffer) {
    if (buffer.length === 0 || buffer.length > MAX_BYTES) {
      throw new DomainException(
        DomainErrorCode.VALIDATION_ERROR,
        'El archivo debe pesar entre 1 byte y 15 MB.',
        HttpStatus.BAD_REQUEST,
        'Tamaño inválido',
      );
    }

    const hexHead = buffer.subarray(0, 12).toString('hex');
    const detected = FILE_TYPES.find((t) => hexHead.startsWith(t.magic));
    if (!detected) {
      throw new DomainException(
        DomainErrorCode.VALIDATION_ERROR,
        'Formato no permitido: solo PDF, JPG o PNG reales (magic bytes).',
        HttpStatus.BAD_REQUEST,
        'Formato inválido',
      );
    }

    const sha256Hash = createHash('sha256').update(buffer).digest('hex');
    const storageRef = `kyc/${requestId.toString()}/${randomUUID()}.${detected.extension}`;

    await this.s3.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: storageRef,
        Body: buffer,
        ContentType: detected.mimeType,
      }),
    );

    const saved = await this.prisma.verificationDocument.create({
      data: {
        verificationRequestId: requestId,
        fileName: fileName.slice(0, 255),
        storageRef,
        sha256Hash,
        mimeType: detected.mimeType,
      },
    });

    return {
      id: saved.id.toString(),
      fileName: saved.fileName,
      storageRef: saved.storageRef,
      sha256Hash: saved.sha256Hash,
      mimeType: saved.mimeType,
    };
  }

  async reauthorize(params: { code?: string; refreshToken?: string; redirectUri?: string }) {
    let nextRefresh = params.refreshToken ?? null;
    if (params.code) {
      const client = new OAuth2Client(
        process.env.GMAIL_CLIENT_ID,
        process.env.GMAIL_CLIENT_SECRET,
        params.redirectUri ?? process.env.GMAIL_REDIRECT_URI,
      );
      const { tokens } = await client.getToken(params.code);
      if (!tokens.refresh_token) {
        throw new DomainException(
          DomainErrorCode.VALIDATION_ERROR,
          'Google no devolvió refresh_token para ese código.',
          HttpStatus.BAD_REQUEST,
          'Reautorización fallida',
        );
      }
      nextRefresh = tokens.refresh_token;
    }

    if (!nextRefresh) {
      throw new DomainException(
        DomainErrorCode.VALIDATION_ERROR,
        'Debes enviar code o refreshToken.',
        HttpStatus.BAD_REQUEST,
        'Solicitud inválida',
      );
    }

    this.refreshToken = nextRefresh;
    this.authorizedAt = new Date();
    this.day6AlertSent = false;

    return {
      authorizedAt: this.authorizedAt.toISOString(),
      status: 'REAUTHORIZED',
    };
  }

  private flattenParts(part?: GmailPart): GmailPart[] {
    if (!part) return [];
    const nested = (part.parts ?? []).flatMap((p) => this.flattenParts(p));
    return [part, ...nested];
  }

  private async getAccessToken(): Promise<string> {
    const client = new OAuth2Client(
      process.env.GMAIL_CLIENT_ID,
      process.env.GMAIL_CLIENT_SECRET,
      process.env.GMAIL_REDIRECT_URI,
    );
    client.setCredentials({ refresh_token: this.refreshToken });
    const { token } = await client.getAccessToken();
    if (!token) throw new Error('No se pudo obtener access token de Gmail');
    return token;
  }
}
