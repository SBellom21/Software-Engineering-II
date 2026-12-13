import { Body, Controller, Get, HttpCode, HttpStatus, Param, Patch, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  DomainErrorCode,
  RegisterPushTokenDto,
  RegisterPushTokenSchema,
} from '@arriendos/api-types';
import { DomainException } from '../../common/Exceptions/domain.exception';
import { ZodValidationPipe } from '../../common/Pipes/zod-validation.pipe';
import { Auth, AuthenticatedUser, CurrentUser } from '../auth/auth.guard';
import { NotificationsService } from './notifications.service';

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

@ApiTags('Notifications')
@Controller('users/me')
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Post('push-token')
  @Auth()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Registra o actualiza el token Expo Push del dispositivo' })
  registerPushToken(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(RegisterPushTokenSchema)) dto: RegisterPushTokenDto,
  ) {
    return this.notifications.registerPushToken(user.id, dto);
  }

  @Get('notifications')
  @Auth()
  @ApiOperation({ summary: 'Lista las últimas notificaciones internas del usuario' })
  listNotifications(@CurrentUser() user: AuthenticatedUser) {
    return this.notifications.listForUser(user.id);
  }

  @Patch('notifications/:id/read')
  @Auth()
  @ApiOperation({ summary: 'Marca una notificación como leída' })
  markAsRead(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.notifications.markAsRead(user.id, parseBigIntId(id));
  }
}
