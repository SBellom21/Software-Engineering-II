import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  CreateLeaseDto,
  CreateLeaseSchema,
  CreateRatingDto,
  CreateRatingSchema,
  DomainErrorCode,
  EndLeaseDto,
  EndLeaseSchema,
} from '@arriendos/api-types';
import { UserRole } from '@prisma/client';
import { DomainException } from '../../common/Exceptions/domain.exception';
import { ZodValidationPipe } from '../../common/Pipes/zod-validation.pipe';
import { Auth, AuthenticatedUser, CurrentUser } from '../auth/auth.guard';
import { LeasesService } from './leases.service';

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

@ApiTags('Leases & Ratings')
@Controller('leases')
@Auth(UserRole.TENANT, UserRole.LANDLORD)
export class LeasesController {
  constructor(private readonly leases: LeasesService) {}

  @Post()
  @ApiOperation({ summary: 'Propone iniciar un contrato de arriendo desde una solicitud ACTIVE' })
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(CreateLeaseSchema)) dto: CreateLeaseDto,
  ) {
    return this.leases.create(user, dto);
  }

  @Get()
  @ApiOperation({ summary: 'Lista los contratos de arriendo del usuario autenticado' })
  list(@CurrentUser() user: AuthenticatedUser) {
    return this.leases.list(user);
  }

  @Post(':id/confirm')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Confirma el arriendo; con ambas confirmaciones pasa a ACTIVE' })
  confirm(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.leases.confirm(user, parseBigIntId(id));
  }

  @Post(':id/end')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Finaliza el arriendo (ENDED) y habilita calificaciones (BR-41)' })
  end(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(EndLeaseSchema)) dto: EndLeaseDto,
  ) {
    return this.leases.end(user, parseBigIntId(id), dto);
  }

  @Post(':id/ratings')
  @ApiOperation({ summary: 'Califica 1-5 estrellas tras finalizar el arriendo (BR-41, BR-43)' })
  createRating(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(CreateRatingSchema)) dto: CreateRatingDto,
  ) {
    return this.leases.createRating(user, parseBigIntId(id), dto);
  }
}
