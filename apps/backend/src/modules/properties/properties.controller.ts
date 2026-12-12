import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  CreatePropertyDto,
  CreatePropertySchema,
  DomainErrorCode,
  SearchPropertiesQueryDto,
  SearchPropertiesQuerySchema,
  SwipeFeedQueryDto,
  SwipeFeedQuerySchema,
  UpdatePropertyDto,
  UpdatePropertySchema,
} from '@arriendos/api-types';
import { UserRole } from '@prisma/client';
import { DomainException } from '../../common/Exceptions/domain.exception';
import { ZodValidationPipe } from '../../common/Pipes/zod-validation.pipe';
import { Auth, AuthenticatedUser, CurrentUser } from '../auth/auth.guard';
import {
  PropertiesStorageService,
  UploadUrlsRequestDto,
  UploadUrlsRequestSchema,
} from './properties-storage.service';
import { PropertiesService } from './properties.service';

function parseBigIntId(raw: string): bigint {
  if (!/^[1-9]\d{0,17}$/.test(raw)) {
    throw new DomainException(
      DomainErrorCode.VALIDATION_ERROR,
      'El id de inmueble debe ser un entero positivo.',
      HttpStatus.BAD_REQUEST,
      'Id inválido',
    );
  }
  return BigInt(raw);
}

@ApiTags('Properties')
@Controller()
export class PropertiesController {
  constructor(
    private readonly properties: PropertiesService,
    private readonly storage: PropertiesStorageService,
  ) {}

  @Get('landlord/properties')
  @Auth(UserRole.LANDLORD)
  @ApiOperation({ summary: 'Lista todos los inmuebles propios del arrendador' })
  listMyProperties(@CurrentUser() user: AuthenticatedUser) {
    return this.properties.listLandlordProperties(user.id);
  }

  @Post('landlord/properties/upload-urls')
  @Auth(UserRole.LANDLORD)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Genera URLs prefirmadas PUT hacia MinIO/S3 para fotos del inmueble' })
  createUploadUrls(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(UploadUrlsRequestSchema)) dto: UploadUrlsRequestDto,
  ) {
    return this.storage.createPresignedUploadUrls(user.id, dto);
  }

  @Post('landlord/properties')
  @Auth(UserRole.LANDLORD)
  @ApiOperation({ summary: 'Publica inmueble en Bogotá (ST_Contains BR-28, encuesta y reglas)' })
  createProperty(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(CreatePropertySchema)) dto: CreatePropertyDto,
  ) {
    return this.properties.createProperty(user.id, dto);
  }

  @Patch('landlord/properties/:id')
  @Auth(UserRole.LANDLORD)
  @ApiOperation({ summary: 'Actualiza datos, fotos o reglas de un inmueble propio (BR-08)' })
  updateProperty(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(UpdatePropertySchema)) dto: UpdatePropertyDto,
  ) {
    return this.properties.updateProperty(user.id, parseBigIntId(id), dto);
  }

  @Post('landlord/properties/:id/deactivate')
  @Auth(UserRole.LANDLORD)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Desactiva un inmueble sin arriendos activos (BR-32)' })
  deactivateProperty(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.properties.deactivateProperty(user.id, parseBigIntId(id));
  }

  @Get('properties/search')
  @Auth()
  @ApiOperation({ summary: 'Búsqueda filtrada de inmuebles disponibles ordenada por VisibilityScore' })
  searchProperties(
    @CurrentUser() user: AuthenticatedUser,
    @Query(new ZodValidationPipe(SearchPropertiesQuerySchema)) query: SearchPropertiesQueryDto,
  ) {
    return this.properties.searchProperties(user, query);
  }

  @Get('properties/swipe-feed')
  @Auth(UserRole.TENANT)
  @ApiOperation({ summary: 'Feed de swipe (RNF-12): lotes de 20 inmuebles no propios ni valorados' })
  swipeFeed(
    @CurrentUser() user: AuthenticatedUser,
    @Query(new ZodValidationPipe(SwipeFeedQuerySchema)) query: SwipeFeedQueryDto,
  ) {
    return this.properties.swipeFeed(user, query);
  }
}
