import { Controller, Get, HttpException, HttpStatus, Query, UseGuards } from '@nestjs/common';
import { ApiHeader, ApiOperation, ApiTags } from '@nestjs/swagger';
import { SwipeFeedQuery, SwipeFeedQuerySchema } from '@arriendos/api-types';
import {
  AuthUser,
  CurrentUser,
  XUserIdGuard,
  ZodValidationPipe,
} from '../interactions';
import { PropertiesService } from './properties.service';

@ApiTags('Properties')
@Controller('properties')
@UseGuards(XUserIdGuard)
@ApiHeader({
  name: 'x-user-id',
  required: true,
  description: 'Auth temporal (stub). TODO: sustituir por Bearer/JwtAuthGuard.',
})
export class PropertiesController {
  constructor(private readonly properties: PropertiesService) {}

  @Get('swipe-feed')
  @ApiOperation({
    summary: 'Feed de swipe (RNF-12): 20 inmuebles AVAILABLE no propios y no valorados',
  })
  async swipeFeed(
    @CurrentUser() user: AuthUser,
    @Query(new ZodValidationPipe(SwipeFeedQuerySchema)) query: SwipeFeedQuery,
  ) {
    if (user.role !== 'TENANT') {
      throw new HttpException(
        {
          title: 'Prohibido',
          detail: 'Solo los arrendatarios pueden ver el feed de inmuebles.',
          code: 'ROLE_FORBIDDEN',
        },
        HttpStatus.FORBIDDEN,
      );
    }
    return this.properties.swipeFeed({ tenantId: user.id, cursor: query.cursor });
  }
}
