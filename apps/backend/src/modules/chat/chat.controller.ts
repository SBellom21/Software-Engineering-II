import { Body, Controller, Get, Param, Post, Query, HttpStatus } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  DomainErrorCode,
  MessagesQueryDto,
  MessagesQuerySchema,
  SendMessageDto,
  SendMessageSchema,
} from '@arriendos/api-types';
import { DomainException } from '../../common/Exceptions/domain.exception';
import { ZodValidationPipe } from '../../common/Pipes/zod-validation.pipe';
import { Auth, AuthenticatedUser, CurrentUser } from '../auth/auth.guard';
import { ChatGateway } from './chat.gateway';
import { ChatService } from './chat.service';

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

@ApiTags('Chat')
@Controller('official-requests/:id/messages')
export class ChatController {
  constructor(
    private readonly chat: ChatService,
    private readonly gateway: ChatGateway,
  ) {}

  @Get()
  @Auth()
  @ApiOperation({ summary: 'Historial paginado de mensajes + bandera showDisclaimer (BR-15)' })
  listMessages(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Query(new ZodValidationPipe(MessagesQuerySchema)) query: MessagesQueryDto,
  ) {
    return this.chat.listMessages(user.id, parseBigIntId(id), query);
  }

  @Post()
  @Auth()
  @ApiOperation({ summary: 'Respaldo REST para enviar mensajes y retransmitir por Socket.IO' })
  async sendMessage(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(SendMessageSchema)) dto: SendMessageDto,
  ) {
    const saved = await this.chat.sendMessage(user.id, parseBigIntId(id), dto);
    this.gateway.server?.to(`request:${id}`).emit('chat:message', saved);
    return saved;
  }
}
