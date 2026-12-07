import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { SwipeFeedQuery, SwipeFeedQuerySchema, UserRole } from '@arriendos/api-types';
import { JwtAuthGuard, Roles, RolesGuard } from '../auth';
import { AuthUser, CurrentUser, ZodValidationPipe } from '../interactions';
import { PropertiesService } from './properties.service';

@ApiTags('Properties')
@Controller('properties')
@UseGuards(JwtAuthGuard, RolesGuard)
export class PropertiesController {
  constructor(private readonly properties: PropertiesService) {}

  @Get('swipe-feed')
  @Roles(UserRole.TENANT)
  @ApiOperation({
    summary: 'Feed de swipe (RNF-12): 20 inmuebles AVAILABLE no propios y no valorados',
  })
  async swipeFeed(
    @CurrentUser() user: AuthUser,
    @Query(new ZodValidationPipe(SwipeFeedQuerySchema)) query: SwipeFeedQuery,
  ) {
    return this.properties.swipeFeed({ tenantId: user.id, cursor: query.cursor });
  }
}
