import { Body, Controller, Get, Param, Post, UseGuards } from '@nestjs/common';
import {
  ApiHeader,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import {
  DecisionDto,
  DecisionSchema,
  IdParamSchema,
  SwipeDto,
  SwipeSchema,
} from '@arriendos/api-types';
import { CurrentUser } from './auth/current-user.decorator';
import { AuthUser, XUserIdGuard } from './auth/x-user-id.guard';
import { InteractionsService } from './interactions.service';
import { ZodValidationPipe } from './zod-validation.pipe';

const idParam = new ZodValidationPipe(IdParamSchema);

@ApiTags('Interactions')
@Controller()
@UseGuards(XUserIdGuard)
@ApiHeader({
  name: 'x-user-id',
  required: true,
  description: 'Auth temporal (stub). TODO: sustituir por Bearer/JwtAuthGuard.',
})
export class InteractionsController {
  constructor(private readonly interactions: InteractionsService) {}

  @Post('properties/:id/swipe')
  @ApiOperation({ summary: 'Swipe RIGHT (like, BR-09/BR-10) o LEFT (pass silencioso)' })
  @ApiParam({ name: 'id', description: 'Id de la propiedad (string numérico)' })
  async swipe(
    @CurrentUser() user: AuthUser,
    @Param('id', idParam) propertyId: string,
    @Body(new ZodValidationPipe(SwipeSchema)) body: SwipeDto,
  ) {
    return this.interactions.swipe({
      tenantId: user.id,
      propertyId,
      direction: body.direction,
      rulesConfirmed: body.rulesConfirmed,
    });
  }

  @Get('landlord/properties/:id/likes')
  @ApiOperation({ summary: 'Bandeja de likes PENDING ordenada por visibility score (BR-11)' })
  @ApiParam({ name: 'id', description: 'Id de la propiedad (string numérico)' })
  async landlordLikes(@CurrentUser() user: AuthUser, @Param('id', idParam) propertyId: string) {
    return this.interactions.landlordInbox(user.id, propertyId);
  }

  @Post('landlord/likes/:likeId/decision')
  @ApiOperation({ summary: 'Aceptar/rechazar un like (BR-12; transacción Match + Request)' })
  @ApiParam({ name: 'likeId', description: 'Id del like (string numérico)' })
  async decide(
    @CurrentUser() user: AuthUser,
    @Param('likeId', idParam) likeId: string,
    @Body(new ZodValidationPipe(DecisionSchema)) body: DecisionDto,
  ) {
    return this.interactions.decide({
      landlordId: user.id,
      likeId,
      decision: body.decision === 'ACCEPT' ? 'ACCEPTED' : 'REJECTED',
    });
  }

  @Get('users/me/interactions')
  @ApiOperation({ summary: 'Historial propio del tenant; REJECTED siempre como PENDING (BR-13/BR-20)' })
  async myInteractions(@CurrentUser() user: AuthUser) {
    return this.interactions.myHistory(user.id);
  }
}
