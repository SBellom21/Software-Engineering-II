import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { Cron, CronExpression, Interval } from '@nestjs/schedule';
import { PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { createHash } from 'crypto';
import { OAuth2Client } from 'google-auth-library';
import { PrismaService } from '../../common/prisma/prisma.service';
import { OPEN_STATUSES } from './verification.service';

/**
 * Contrato con notifications (Tomás): registra un proveedor con este token en un módulo @Global.
 * Mientras no exista, la alerta del día 6 queda en el log.
 */
export const PUSH_NOTIFIER = 'PUSH_NOTIFIER';
export interface PushNotifier {
  sendToUsers(
    userIds: bigint[],
    message: { title: string; body: string; data?: Record<string, string> },
  ): Promise<void>;
}

const GMAIL_API = 'https://gmail.googleapis.com/gmail/v1/users/me';
const MAX_BYTES = 15 * 1024 * 1024; // RF-07: máximo 15 MB por archivo
const DAY_MS = 24 * 3600 * 1000;

/** Tipos permitidos según los primeros bytes del archivo (magic bytes), no según la extensión. */
const FILE_TYPES = [
  { mimeType: 'application/pdf', extension: 'pdf', magic: '255044462d' }, // %PDF-
  { mimeType: 'image/jpeg', extension: 'jpg', magic: 'ffd8ff' },
  { mimeType: 'image/png', extension: 'png', magic: '89504e470d0a1a0a' },
];

interface GmailPart {
  filename?: string;
  headers?: Array<{ name: string; value: string }>;
  body?: { attachmentId?: string; size?: number; data?: string };
  parts?: GmailPart[];
}

/**
 * R3: worker que cada 60 s lee el buzón de verificaciones (Gmail API, scope gmail.readonly)
 * desde el último historyId, valida los adjuntos, calcula su SHA-256, los sube sin posibilidad
 * de reemplazo a la bóveda KYC y los registra. Además avisa a los ADMIN el día 6 del token OAuth.
 */
@Injectable()
export class GmailWorker {
  private readonly logger = new Logger(GmailWorker.name);
  private readonly bucket = process.env.S3_BUCKET_KYC || 'arriendos-kyc-vault';
  private readonly s3 = new S3Client({
    region: process.env.S3_REGION || 'auto',
    endpoint: process.env.S3_ENDPOINT || undefined,
    forcePathStyle: !!process.env.S3_ENDPOINT, // MinIO usa rutas /bucket/llave
    credentials: {
      accessKeyId: process.env.S3_ACCESS_KEY_ID ?? '',
      secretAccessKey: process.env.S3_SECRET_ACCESS_KEY ?? '',
    },
  });
  private refreshToken = process.env.GMAIL_REFRESH_TOKEN || null;
  private authorizedAt = process.env.GMAIL_AUTHORIZED_AT
    ? new Date(process.env.GMAIL_AUTHORIZED_AT)
    : null;
  private oauth: OAuth2Client | null = null;
  /** Último historyId procesado. En null (al arrancar) se resincronizan los correos de los últimos 8 días. */
  private historyId: string | null = null;
  private running = false;
  private readonly alertsSent = new Set<string>();

  constructor(
    private readonly prisma: PrismaService,
    @Optional() @Inject(PUSH_NOTIFIER) private readonly push?: PushNotifier,
  ) {
    if (!this.isConfigured()) {
      this.logger.warn(
        'Worker de Gmail en pausa: faltan GMAIL_CLIENT_ID/SECRET, GMAIL_REFRESH_TOKEN o credenciales S3',
      );
    }
  }

  /** Para POST /admin/integrations/gmail/reauthorize (Tomás): cambia el token sin reiniciar. */
  setCredentials(refreshToken: string, authorizedAt: Date = new Date()): void {
    this.refreshToken = refreshToken;
    this.authorizedAt = authorizedAt;
    this.oauth = null;
  }

  isConfigured(): boolean {
    return !!(
      process.env.GMAIL_CLIENT_ID &&
      process.env.GMAIL_CLIENT_SECRET &&
      this.refreshToken &&
      process.env.S3_ACCESS_KEY_ID &&
      process.env.S3_SECRET_ACCESS_KEY
    );
  }

  @Interval('gmail-poll', 60_000)
  async poll(): Promise<void> {
    if (this.running || !this.isConfigured()) return; // un ciclo lento no se solapa con el siguiente
    this.running = true;
    try {
      const { messageIds, historyId } = await this.newMessages();
      let allOk = true;
      for (const id of messageIds) {
        try {
          await this.ingest(id);
        } catch (error) {
          allOk = false;
          this.logger.error(`No se pudo procesar el mensaje ${id}: ${(error as Error).message}`);
        }
      }
      // Si algo falló, el cursor no avanza y se reintenta en el siguiente ciclo (ingest es idempotente).
      if (allOk) this.historyId = historyId;
    } catch (error) {
      if (status(error) === 401 || String(error).includes('invalid_grant')) {
        await this.alertAdmins(
          'REVOKED',
          'Buzón de Gmail desconectado',
          'Gmail rechazó la autorización del buzón de verificaciones. Reconéctalo desde la app de administración.',
        );
      }
      this.logger.error(`Ciclo de Gmail falló: ${(error as Error).message}`);
    } finally {
      this.running = false;
    }
  }

  /** Alerta push preventiva del día 6: el refresh token de Gmail (modo Testing) vence a los 7 días. */
  @Cron(CronExpression.EVERY_HOUR, { name: 'gmail-token-expiry' })
  async checkTokenExpiry(now: Date = new Date()): Promise<void> {
    if (!this.authorizedAt) return;
    const expiresAt = new Date(this.authorizedAt.getTime() + 7 * DAY_MS);
    const daysSince = (now.getTime() - this.authorizedAt.getTime()) / DAY_MS;
    if (daysSince >= 7) {
      await this.alertAdmins(
        'EXPIRED',
        'Buzón de Gmail desconectado',
        'La autorización de Gmail venció y ya no se reciben documentos de verificación. Reconéctalo desde la app de administración.',
        expiresAt,
      );
    } else if (daysSince >= 6) {
      await this.alertAdmins(
        'EXPIRING_SOON',
        'Reconecta el buzón de Gmail',
        `La autorización de Gmail vence el ${expiresAt.toISOString()}. Reconéctala desde la app de administración para no perder documentos.`,
        expiresAt,
      );
    }
  }

  /** IDs de mensajes nuevos desde el último historyId, o búsqueda de los últimos 8 días si no hay cursor. */
  private async newMessages(): Promise<{ messageIds: string[]; historyId: string }> {
    if (this.historyId) {
      try {
        const ids: string[] = [];
        let historyId = this.historyId;
        let pageToken: string | undefined;
        do {
          const params = new URLSearchParams({
            startHistoryId: this.historyId,
            historyTypes: 'messageAdded',
            labelId: 'INBOX',
          });
          if (pageToken) params.set('pageToken', pageToken);
          const page = await this.gmail<{
            history?: Array<{ messagesAdded?: Array<{ message: { id: string } }> }>;
            historyId: string;
            nextPageToken?: string;
          }>(`/history?${params}`);
          page.history?.forEach((h) => h.messagesAdded?.forEach((m) => ids.push(m.message.id)));
          historyId = page.historyId;
          pageToken = page.nextPageToken;
        } while (pageToken);
        return { messageIds: [...new Set(ids)], historyId };
      } catch (error) {
        if (status(error) !== 404) throw error; // 404 = historyId demasiado viejo → resincronizar
      }
    }
    // El historyId se toma antes de buscar para no perder correos que lleguen durante la búsqueda.
    const { historyId } = await this.gmail<{ historyId: string }>('/profile');
    const query = new URLSearchParams({
      q: 'in:inbox subject:VER- newer_than:8d',
      maxResults: '500',
    });
    const list = await this.gmail<{ messages?: Array<{ id: string }> }>(`/messages?${query}`);
    return { messageIds: (list.messages ?? []).map((m) => m.id), historyId };
  }

  /** Procesa un correo. Idempotente: gmail_ingested_messages.gmail_message_id es único. */
  private async ingest(messageId: string): Promise<void> {
    const seen = await this.prisma.gmailIngestedMessage.findUnique({
      where: { gmailMessageId: messageId },
    });
    if (seen) return;

    const message = await this.gmail<{ id: string; historyId: string; payload?: GmailPart }>(
      `/messages/${messageId}?format=full`,
    );
    const header = (name: string) =>
      message.payload?.headers?.find((h) => h.name.toLowerCase() === name)?.value ?? '';
    const from = header('from');
    const sender = (/<([^<>\s]+@[^<>\s]+)>/.exec(from)?.[1] ?? from).trim().toLowerCase();
    const ticket = /\bVER-(\d{4})-(\d{5})\b/i.exec(header('subject'));
    const ticketCode = ticket ? `VER-${ticket[1]}-${ticket[2]}` : null;

    const request = ticketCode
      ? await this.prisma.verificationRequest.findUnique({
          where: { ticketCode },
          include: {
            requester: { select: { email: true } },
            documents: { select: { sha256Hash: true } },
          },
        })
      : null;
    const ingested = (matchedRequestId: bigint | null) =>
      this.prisma.gmailIngestedMessage.create({
        data: {
          gmailMessageId: message.id,
          historyId: message.historyId,
          senderEmail: (sender || 'desconocido').slice(0, 255),
          matchedRequestId,
        },
      });

    // Sin radicado válido o solicitud ya cerrada: se registra para no releerlo, sin guardar adjuntos (Ley 1581).
    if (!request || !(OPEN_STATUSES as readonly string[]).includes(request.status)) {
      await ingested(request?.id ?? null);
      return;
    }

    const knownHashes = new Set(request.documents.map((d) => d.sha256Hash));
    const documents: Array<{
      fileName: string;
      storageRef: string;
      sha256Hash: string;
      mimeType: string;
    }> = [];
    for (const part of attachmentsOf(message.payload)) {
      if ((part.body?.size ?? 0) > MAX_BYTES) continue; // se descarta antes de descargar
      const content = part.body?.attachmentId
        ? Buffer.from(
            (
              await this.gmail<{ data: string }>(
                `/messages/${message.id}/attachments/${part.body.attachmentId}`,
              )
            ).data,
            'base64url',
          )
        : Buffer.from(part.body?.data ?? '', 'base64url');
      const type = FILE_TYPES.find(
        (t) => content.subarray(0, t.magic.length / 2).toString('hex') === t.magic,
      );
      if (!type || content.length === 0 || content.length > MAX_BYTES) continue;

      const sha256Hash = createHash('sha256').update(content).digest('hex');
      if (knownHashes.has(sha256Hash)) continue; // mismo archivo reenviado
      knownHashes.add(sha256Hash);

      const key = `verification-requests/${ticketCode}/${sha256Hash}.${type.extension}`;
      await this.uploadImmutable(key, content, type.mimeType, sha256Hash);
      documents.push({
        fileName:
          (part.filename ?? '').split(/[\\/]/).pop()!.slice(0, 255) ||
          `documento.${type.extension}`,
        storageRef: `s3://${this.bucket}/${key}`,
        sha256Hash,
        mimeType: type.mimeType, // tipo real (magic bytes), no el que declara el correo
      });
    }

    // Si escribe alguien distinto al solicitante, un admin debe revisar el ticket a mano.
    const unmatched = documents.length > 0 && sender !== request.requester.email.toLowerCase();
    await this.prisma.$transaction([
      ...documents.map((doc) =>
        this.prisma.verificationDocument.create({
          data: { verificationRequestId: request.id, ...doc },
        }),
      ),
      ingested(request.id),
      ...(unmatched
        ? [
            this.prisma.verificationRequest.update({
              where: { id: request.id },
              data: { status: 'UNMATCHED_TICKET' },
            }),
          ]
        : []),
    ]);
  }

  /** Subida inmutable a la bóveda: falla si la llave ya existe y S3 verifica el SHA-256. */
  private async uploadImmutable(key: string, content: Buffer, mimeType: string, sha256Hex: string) {
    try {
      await this.s3.send(
        new PutObjectCommand({
          Bucket: this.bucket,
          Key: key,
          Body: content,
          ContentType: mimeType,
          ChecksumSHA256: Buffer.from(sha256Hex, 'hex').toString('base64'),
          IfNoneMatch: '*',
        }),
      );
    } catch (error) {
      // 412: ya existe. Como la llave incluye el SHA-256, es el mismo contenido.
      if (status(error) !== 412) throw error;
    }
  }

  private async gmail<T>(path: string): Promise<T> {
    if (!this.oauth) {
      this.oauth = new OAuth2Client({
        clientId: process.env.GMAIL_CLIENT_ID,
        clientSecret: process.env.GMAIL_CLIENT_SECRET,
      });
      this.oauth.setCredentials({ refresh_token: this.refreshToken });
    }
    return (await this.oauth.request<T>({ url: GMAIL_API + path })).data;
  }

  /** Avisa una sola vez por autorización y tipo de alerta a todos los ADMIN activos. */
  private async alertAdmins(kind: string, title: string, body: string, expiresAt?: Date) {
    const key = `${this.authorizedAt?.toISOString() ?? this.refreshToken}:${kind}`;
    if (this.alertsSent.has(key)) return;
    const admins = await this.prisma.user.findMany({
      where: { role: 'ADMIN', status: 'ACTIVE', anonymizedAt: null },
    });
    const data = {
      type: 'GMAIL_TOKEN_EXPIRY',
      state: kind,
      expiresAt: expiresAt?.toISOString() ?? '',
    };
    if (this.push)
      await this.push.sendToUsers(
        admins.map((a) => a.id),
        { title, body, data },
      );
    else this.logger.warn(`[push sin implementar] ${title}: ${body}`);
    this.alertsSent.add(key);
  }
}

/** Recorre las partes MIME y devuelve las que son adjuntos (tienen nombre de archivo). */
function attachmentsOf(part: GmailPart | undefined): GmailPart[] {
  if (!part) return [];
  const own = part.filename && (part.body?.attachmentId || part.body?.data) ? [part] : [];
  return [...own, ...(part.parts ?? []).flatMap(attachmentsOf)];
}

/** Código HTTP de un error de Google o de S3. */
function status(error: unknown): number | undefined {
  const e = error as { response?: { status?: number }; $metadata?: { httpStatusCode?: number } };
  return e?.response?.status ?? e?.$metadata?.httpStatusCode;
}
