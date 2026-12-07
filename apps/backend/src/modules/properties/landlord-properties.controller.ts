import { Body, Controller, Get, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  CreatePropertyDto,
  CreatePropertySchema,
  IdParamSchema,
  UpdatePropertyDto,
  UpdatePropertySchema,
  UserRole,
} from '@arriendos/api-types';
import { JwtAuthGuard, Roles, RolesGuard } from '../auth';
import { AuthUser, CurrentUser, ZodValidationPipe } from '../interactions';
import { PropertiesService } from './properties.service';

/**
 * Publicar, editar, desactivar y consultar las propias del arrendador.
 * Rutas bajo /landlord/properties (JwtAuthGuard + RolesGuard).
 * El swipe-feed usa los mismos guards en PropertiesController.
 */
@ApiTags('Landlord Properties')
@ApiBearerAuth()
@Controller('landlord/properties')
@UseGuards(JwtAuthGuard, RolesGuard)
export class LandlordPropertiesController {
  constructor(private readonly properties: PropertiesService) {}

  @Post()
  @Roles(UserRole.LANDLORD)
  @ApiOperation({ summary: 'Publicar inmueble AVAILABLE + reglas + cuestionario + score (transacción)' })
  async publish(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(CreatePropertySchema)) body: CreatePropertyDto,
  ) {
    return this.properties.publish({ landlordId: user.id, ...body });
  }

  @Patch(':id')
  @Roles(UserRole.LANDLORD)
  @ApiOperation({ summary: 'Editar la misma fila (BR-08) y recalcular el puntaje (transacción)' })
  async update(
    @CurrentUser() user: AuthUser,
    @Param('id', new ZodValidationPipe(IdParamSchema)) id: string,
    @Body(new ZodValidationPipe(UpdatePropertySchema)) body: UpdatePropertyDto,
  ) {
    return this.properties.update({ landlordId: user.id, propertyId: id, ...body });
  }

  @Get()
  @Roles(UserRole.LANDLORD)
  @ApiOperation({ summary: 'Listar solo las propiedades del arrendador autenticado' })
  async listMine(@CurrentUser() user: AuthUser) {
    return this.properties.listMine(user.id);
  }
}
