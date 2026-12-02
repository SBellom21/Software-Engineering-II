import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { BigIntId, validate } from '../../common/helpers';
import { Auth, AuthenticatedUser, CurrentUser } from '../auth/auth.guard';
import { OfficialRequestsService } from './official-requests.service';

const CreateBody = z.object({
  propertyId: BigIntId,
  /** BR-40: debe ser true; si llega false se responde 422 (no 400) para que móvil muestre las reglas. */
  rulesConfirmed: z.boolean({ required_error: 'rulesConfirmed es obligatorio' }),
});

const InboxQuery = z.object({
  propertyId: BigIntId.optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});

export type CreateOfficialRequestDto = z.infer<typeof CreateBody>;
export type InboxQueryDto = z.infer<typeof InboxQuery>;

@ApiTags('Official requests')
@Controller()
export class OfficialRequestsController {
  constructor(private readonly service: OfficialRequestsService) {}

  /** POST /official-requests: el inquilino envía una solicitud desde la búsqueda. */
  @Post('official-requests')
  @Auth('TENANT')
  create(
    @CurrentUser() tenant: AuthenticatedUser,
    @Body(validate(CreateBody)) dto: CreateOfficialRequestDto,
  ) {
    return this.service.create(tenant, dto);
  }

  /** GET /landlord/official-requests: bandeja del arrendador ordenada por VisibilityScore DESC. */
  @Get('landlord/official-requests')
  @Auth('LANDLORD')
  inbox(
    @CurrentUser() landlord: AuthenticatedUser,
    @Query(validate(InboxQuery)) query: InboxQueryDto,
  ) {
    return this.service.inbox(landlord, query);
  }
}
