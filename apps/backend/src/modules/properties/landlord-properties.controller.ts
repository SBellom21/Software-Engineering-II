import { Body, Controller, Get, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CreatePropertyDto, CreatePropertySchema, UserRole } from '@arriendos/api-types';
import { JwtAuthGuard, Roles, RolesGuard } from '../auth';
import { AuthUser, CurrentUser, ZodValidationPipe } from '../interactions';
import { PropertiesService } from './properties.service';

/**
 * Publicar y consultar las propias del arrendador.
 * Rutas bajo /landlord/properties (JwtAuthGuard + RolesGuard).
 * El swipe-feed sigue en PropertiesController con XUserIdGuard (sin tocarlo).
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

  @Get()
  @Roles(UserRole.LANDLORD)
  @ApiOperation({ summary: 'Listar solo las propiedades del arrendador autenticado' })
  async listMine(@CurrentUser() user: AuthUser) {
    return this.properties.listMine(user.id);
  }
}
