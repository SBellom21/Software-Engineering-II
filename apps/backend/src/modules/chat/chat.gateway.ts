import { JwtService } from '@nestjs/jwt';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
  WsException,
} from '@nestjs/websockets';
import { SendMessageSchema } from '@arriendos/api-types';
import { Server, Socket } from 'socket.io';
import { PrismaService } from '../../common/prisma/prisma.service';
import { ChatService } from './chat.service';

interface SocketUserData {
  userId?: bigint;
}

@WebSocketGateway({ namespace: '/ws/chat', cors: { origin: false } })
export class ChatGateway implements OnGatewayConnection {
  @WebSocketServer()
  server!: Server;

  constructor(
    private readonly jwt: JwtService,
    private readonly prisma: PrismaService,
    private readonly chat: ChatService,
  ) {}

  async handleConnection(client: Socket): Promise<void> {
    const authHeader = String(client.handshake.headers?.authorization ?? '');
    const headerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : '';
    const rawToken =
      typeof client.handshake.auth?.token === 'string'
        ? client.handshake.auth.token
        : headerToken;

    const payload = await this.jwt.verifyAsync(rawToken).catch(() => null);
    if (!payload || payload.typ !== 'access') {
      client.disconnect(true);
      return;
    }

    const user = await this.prisma.user.findUnique({
      where: { id: BigInt(payload.sub) },
      select: { id: true, status: true, tokenVersion: true, anonymizedAt: true },
    });

    if (!user || user.anonymizedAt || user.status !== 'ACTIVE' || user.tokenVersion !== payload.tv) {
      client.disconnect(true);
      return;
    }

    (client.data as SocketUserData).userId = user.id;
    await client.join(`user:${user.id.toString()}`);
  }

  emitAccountRevoked(userId: bigint, reason: string): void {
    const room = `user:${userId.toString()}`;
    this.server?.to(room).emit('account:revoked', { reason });
    this.server?.in(room).disconnectSockets(true);
  }

  @SubscribeMessage('chat:join')
  async handleJoin(
    @ConnectedSocket() client: Socket,
    @MessageBody() body: { officialRequestId?: string },
  ) {
    const userId = (client.data as SocketUserData).userId;
    if (!userId || !body?.officialRequestId || !/^[1-9]\d{0,17}$/.test(body.officialRequestId)) {
      throw new WsException('Solicitud inválida');
    }

    const reqId = BigInt(body.officialRequestId);
    const { showDisclaimer } = await this.chat.assertParticipantAndLoadContext(userId, reqId);
    const room = `request:${body.officialRequestId}`;
    await client.join(room);

    return { joined: true, room, showDisclaimer };
  }

  @SubscribeMessage('chat:send')
  async handleSend(
    @ConnectedSocket() client: Socket,
    @MessageBody()
    payload: { officialRequestId?: string; body?: string; clientMsgId?: string },
  ) {
    const userId = (client.data as SocketUserData).userId;
    if (!userId || !payload?.officialRequestId || !/^[1-9]\d{0,17}$/.test(payload.officialRequestId)) {
      throw new WsException('Solicitud inválida');
    }

    const parsed = SendMessageSchema.safeParse({
      body: payload.body,
      clientMsgId: payload.clientMsgId,
    });
    if (!parsed.success) {
      throw new WsException(parsed.error.issues[0]?.message ?? 'Mensaje inválido');
    }

    const saved = await this.chat.sendMessage(
      userId,
      BigInt(payload.officialRequestId),
      parsed.data,
    );

    this.server.to(`request:${payload.officialRequestId}`).emit('chat:message', saved);
    return saved;
  }
}
