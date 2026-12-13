import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  DomainErrorCode,
  LikeDecisionDto,
  LikeDecisionSchema,
  SwipeDto,
  SwipeSchema,
} from '@arriendos/api-types';
import { UserRole } from '@prisma/client';
import { DomainException } from '../../common/Exceptions/domain.exception';
import { ZodValidationPipe } from '../../common/Pipes/zod-validation.pipe';
import { Auth, AuthenticatedUser, CurrentUser } from '../auth/auth.guard';
import { InteractionsService } from './interactions.service';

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

@ApiTags('Interactions & Swipe')
@Controller()
export class InteractionsController {
  constructor(private readonly interactions: InteractionsService) {}

  @Post('properties/:id/swipe')
  @Auth(UserRole.TENANT)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Swipe LEFT (PASS silencioso) o RIGHT (Like PENDING con reglas BR-09)' })
  swipe(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(SwipeSchema)) dto: SwipeDto,
  ) {
    return this.interactions.swipe(user, parseBigIntId(id), dto);
  }

  @Get('landlord/properties/:id/likes')
  @Auth(UserRole.LANDLORD)
  @ApiOperation({ summary: 'Bandeja de Me Gusta recibidos ordenada por VisibilityScore DESC' })
  landlordLikes(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.interactions.landlordInbox(user.id, parseBigIntId(id));
  }

  @Post('landlord/likes/:likeId/decision')
  @Auth(UserRole.LANDLORD)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Acepta (crea Match + Solicitud Oficial BR-36) o rechaza en privado' })
  decide(
    @CurrentUser() user: AuthenticatedUser,
    @Param('likeId') likeId: string,
    @Body(new ZodValidationPipe(LikeDecisionSchema)) dto: LikeDecisionDto,
  ) {
    return this.interactions.decide(user.id, parseBigIntId(likeId), dto);
  }

  @Get('users/me/interactions')
  @Auth()
  @ApiOperation({ summary: 'Historial propio del usuario (sin exponer rechazos RNF-12)' })
  myHistory(@CurrentUser() user: AuthenticatedUser) {
    return this.interactions.myHistory(user.id);
  }
}
