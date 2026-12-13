import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  CreateOfficialRequestDto,
  CreateOfficialRequestSchema,
  OfficialRequestsInboxQueryDto,
  OfficialRequestsInboxQuerySchema,
} from '@arriendos/api-types';
import { UserRole } from '@prisma/client';
import { ZodValidationPipe } from '../../common/Pipes/zod-validation.pipe';
import { Auth, AuthenticatedUser, CurrentUser } from '../auth/auth.guard';
import { OfficialRequestsService } from './official-requests.service';

@ApiTags('Official requests')
@Controller()
export class OfficialRequestsController {
  constructor(private readonly service: OfficialRequestsService) {}

  @Post('official-requests')
  @Auth(UserRole.TENANT)
  @ApiOperation({ summary: 'Envía solicitud oficial desde búsqueda (BR-40, BR-48, BR-33)' })
  create(
    @CurrentUser() tenant: AuthenticatedUser,
    @Body(new ZodValidationPipe(CreateOfficialRequestSchema)) dto: CreateOfficialRequestDto,
  ) {
    return this.service.create(tenant, dto);
  }

  @Get('landlord/official-requests')
  @Auth(UserRole.LANDLORD)
  @ApiOperation({ summary: 'Bandeja de solicitudes oficiales ordenada por VisibilityScore DESC' })
  inbox(
    @CurrentUser() landlord: AuthenticatedUser,
    @Query(new ZodValidationPipe(OfficialRequestsInboxQuerySchema))
    query: OfficialRequestsInboxQueryDto,
  ) {
    return this.service.inbox(landlord, query);
  }

  @Get('tenant/official-requests')
  @Auth(UserRole.TENANT)
  @ApiOperation({ summary: 'Lista las solicitudes oficiales y chats activos del inquilino' })
  tenantInbox(@CurrentUser() tenant: AuthenticatedUser) {
    return this.service.tenantInbox(tenant.id);
  }
}
