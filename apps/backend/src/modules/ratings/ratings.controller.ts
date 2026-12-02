import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { BigIntId, validate } from '../../common/helpers';
import { Auth, AuthenticatedUser, CurrentUser } from '../auth/auth.guard';
import { RatingsService } from './ratings.service';

const CreateBody = z.object({
  /** BR-43: entero de 1 a 5 (también lo exige chk_ratings_stars_range en la BD). */
  stars: z
    .number({ required_error: 'stars es obligatorio' })
    .int('stars debe ser un entero')
    .min(1)
    .max(5),
  /** Opcional; vacío se guarda como null. */
  comment: z
    .string()
    .trim()
    .max(1000)
    .nullish()
    .transform((value) => value || null),
});

const PageQuery = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).default(0),
});

export type CreateRatingDto = z.infer<typeof CreateBody>;
export type PageQueryDto = z.infer<typeof PageQuery>;

@ApiTags('Ratings')
@Controller()
export class RatingsController {
  constructor(private readonly ratings: RatingsService) {}

  /** POST /leases/:id/ratings: califica 1-5 a la otra parte de un arriendo ENDED (BR-41). Inmutable. */
  @Post('leases/:id/ratings')
  @Auth('TENANT', 'LANDLORD')
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', validate(BigIntId)) leaseId: bigint,
    @Body(validate(CreateBody)) dto: CreateRatingDto,
  ) {
    return this.ratings.create(user, leaseId, dto);
  }

  /** GET /ratings/tenants/:id: reputación pública de un inquilino. */
  @Get('ratings/tenants/:id')
  @Auth()
  forTenant(
    @Param('id', validate(BigIntId)) tenantId: bigint,
    @Query(validate(PageQuery)) query: PageQueryDto,
  ) {
    return this.ratings.forTenant(tenantId, query);
  }

  /** GET /ratings/properties/:id: reputación pública de un inmueble. */
  @Get('ratings/properties/:id')
  @Auth()
  forProperty(
    @Param('id', validate(BigIntId)) propertyId: bigint,
    @Query(validate(PageQuery)) query: PageQueryDto,
  ) {
    return this.ratings.forProperty(propertyId, query);
  }

  /** GET /users/me/ratings: lo que me han calificado y lo que yo califiqué, con mi promedio. */
  @Get('users/me/ratings')
  @Auth('TENANT', 'LANDLORD')
  mine(@CurrentUser() user: AuthenticatedUser) {
    return this.ratings.mine(user);
  }
}
