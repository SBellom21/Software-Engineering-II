import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Req } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  CreateReportDto,
  CreateReportSchema,
  DomainErrorCode,
  ModerateUserDto,
  ModerateUserSchema,
} from '@arriendos/api-types';
import { UserRole } from '@prisma/client';
import { Request } from 'express';
import { DomainException } from '../../common/Exceptions/domain.exception';
import { ZodValidationPipe } from '../../common/Pipes/zod-validation.pipe';
import { AdminAuth } from '../auth/admin-auth.guard';
import { Auth, AuthenticatedUser, CurrentUser } from '../auth/auth.guard';
import { ModerationService } from './moderation.service';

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

@ApiTags('Moderation')
@Controller()
export class ModerationController {
  constructor(private readonly moderation: ModerationService) {}

  @Post('reports')
  @Auth(UserRole.TENANT, UserRole.LANDLORD)
  @ApiOperation({ summary: 'Reporta una cuenta por mal comportamiento' })
  createReport(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(CreateReportSchema)) dto: CreateReportDto,
  ) {
    return this.moderation.createReport(user.id, dto);
  }

  @Get('admin/reports')
  @AdminAuth()
  @ApiOperation({ summary: 'Lista los reportes para moderación administrativa' })
  listReports() {
    return this.moderation.listReports();
  }

  @Post('admin/users/:id/moderate')
  @AdminAuth()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Suspende/bloquea/reactiva cuenta y revoca sesiones + WS (BR-21)' })
  moderateUser(
    @CurrentUser() admin: AuthenticatedUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(ModerateUserSchema)) dto: ModerateUserDto,
    @Req() req: Request,
  ) {
    return this.moderation.moderateUser(admin.id, parseBigIntId(id), dto, req.ip ?? 'unknown');
  }
}
