import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { BigIntId, IsoDate, validate } from '../../common/helpers';
import { Auth, AuthenticatedUser, CurrentUser } from '../auth/auth.guard';
import { LeasesService } from './leases.service';

const CreateBody = z.object({
  officialRequestId: BigIntId,
  startDate: IsoDate, // fecha acordada en el chat
  endDate: IsoDate.optional(), // fin previsto; si llega debe ser posterior a startDate
});

/** Sin endDate se usa la fecha de hoy en Bogotá. */
const EndBody = z
  .object({ endDate: IsoDate.optional() })
  .optional()
  .transform((value) => value ?? {});

const ListQuery = z.object({
  status: z.enum(['PENDING', 'ACTIVE', 'ENDED']).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});

export type CreateLeaseDto = z.infer<typeof CreateBody>;
export type EndLeaseDto = z.infer<typeof EndBody>;
export type ListLeasesDto = z.infer<typeof ListQuery>;

@ApiTags('Leases')
@Controller('leases')
@Auth('TENANT', 'LANDLORD')
export class LeasesController {
  constructor(private readonly leases: LeasesService) {}

  /** POST /leases: una de las partes propone el arriendo desde una solicitud oficial ACTIVE. */
  @Post()
  create(@CurrentUser() user: AuthenticatedUser, @Body(validate(CreateBody)) dto: CreateLeaseDto) {
    return this.leases.create(user, dto);
  }

  /** GET /leases: historial de mis arriendos, el más reciente primero. */
  @Get()
  list(@CurrentUser() user: AuthenticatedUser, @Query(validate(ListQuery)) query: ListLeasesDto) {
    return this.leases.list(user, query);
  }

  @Get(':id')
  getOne(@CurrentUser() user: AuthenticatedUser, @Param('id', validate(BigIntId)) id: bigint) {
    return this.leases.getOne(user, id);
  }

  /** POST /leases/:id/confirm: con ambas confirmaciones pasa a ACTIVE. */
  @Post(':id/confirm')
  @HttpCode(HttpStatus.OK)
  confirm(@CurrentUser() user: AuthenticatedUser, @Param('id', validate(BigIntId)) id: bigint) {
    return this.leases.confirm(user, id);
  }

  /** POST /leases/:id/end: pasa a ENDED y habilita las calificaciones. */
  @Post(':id/end')
  @HttpCode(HttpStatus.OK)
  end(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', validate(BigIntId)) id: bigint,
    @Body(validate(EndBody)) dto: EndLeaseDto,
  ) {
    return this.leases.end(user, id, dto);
  }
}
