import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { BigIntId, validate } from '../../common/helpers';
import { Auth, AuthenticatedUser, CurrentUser } from '../auth/auth.guard';
import { SwipeService } from './swipe.service';

const FeedQuery = z.object({
  /** `nextCursor` de la página anterior (id del último inmueble recibido). */
  cursor: BigIntId.optional(),
  limit: z.coerce.number().int().min(1).max(20).default(20), // lote de 20 del plan
});

const SwipeBody = z.object({
  direction: z.enum(['LEFT', 'RIGHT']),
  /** BR-09: obligatorio en RIGHT (si falta o es false → 422). En LEFT se ignora. */
  rulesConfirmed: z.boolean().optional(),
});

const HistoryQuery = z.object({
  cursor: BigIntId.optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  action: z.enum(['LIKE', 'PASS', 'ACCEPT', 'REJECT', 'MATCH', 'REQUEST']).optional(),
});

export type FeedQueryDto = z.infer<typeof FeedQuery>;
export type SwipeDto = z.infer<typeof SwipeBody>;
export type HistoryQueryDto = z.infer<typeof HistoryQuery>;

/**
 * R4. Las rutas cuelgan de /properties pero viven aquí para no editar PropertiesModule (Tomás).
 * Tomás debe restringir su `:id` a dígitos para que /properties/swipe-feed no caiga en su ruta.
 */
@ApiTags('Swipe')
@Controller()
export class SwipeController {
  constructor(private readonly service: SwipeService) {}

  /** GET /properties/swipe-feed: lote de inmuebles AVAILABLE, no propios (BR-33) ni vistos (LIKE/PASS). */
  @Get('properties/swipe-feed')
  @Auth('TENANT')
  feed(@CurrentUser() tenant: AuthenticatedUser, @Query(validate(FeedQuery)) query: FeedQueryDto) {
    return this.service.feed(tenant, query);
  }

  /** POST /properties/:id/swipe: LEFT = PASS silencioso (BR-10); RIGHT = Like PENDING (BR-09). */
  @Post('properties/:id/swipe')
  @Auth('TENANT')
  swipe(
    @CurrentUser() tenant: AuthenticatedUser,
    @Param('id', validate(BigIntId)) propertyId: bigint,
    @Body(validate(SwipeBody)) dto: SwipeDto,
  ) {
    return this.service.swipe(tenant, propertyId, dto);
  }

  /** GET /users/me/interactions: historial propio (BR-20). Al TENANT no se le muestra status/decided_at (RNF-12). */
  @Get('users/me/interactions')
  @Auth('TENANT', 'LANDLORD')
  history(
    @CurrentUser() user: AuthenticatedUser,
    @Query(validate(HistoryQuery)) query: HistoryQueryDto,
  ) {
    return this.service.history(user, query);
  }
}
