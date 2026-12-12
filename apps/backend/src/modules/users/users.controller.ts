import  { Body, Controller, Get, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  DataDeletionRequestDto,
  DataDeletionRequestSchema,
  DomainErrorCode,
} from '@arriendos/api-types';
import { DomainException } from '../../common/Exceptions/domain.exception';
import { ZodValidationPipe } from '../../common/Pipes/zod-validation.pipe';
import { PrismaService } from '../../common/prisma/prisma.service';
import { Auth, AuthenticatedUser, CurrentUser } from '../auth/auth.guard';
import { toPublicView } from '../auth/auth.service';
import { DataDeletionService } from './data-deletion.service';

@ApiTags('Users')
@Controller('users')
export class UsersController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly deletion: DataDeletionService,
  ) {}

  @Get('me')
  @Auth()
  async me(@CurrentUser() current: AuthenticatedUser) {
    const user = await this.prisma.user.findFirst({
      where: { id: current.id, anonymizedAt: null },
    });
    if (!user) {
      throw new DomainException(
        DomainErrorCode.RESOURCE_NOT_FOUND,
        'La cuenta no existe.',
        HttpStatus.NOT_FOUND,
        'No encontrado',
      );
    }
    return toPublicView(user);
  }

  @Post('me/data-deletion')
  @Auth()
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({ summary: 'Ley 1581: solicita supresión de datos personales (plazo <= 48h)' })
  requestDeletion(
    @CurrentUser() current: AuthenticatedUser,
    @Body(new ZodValidationPipe(DataDeletionRequestSchema)) dto: DataDeletionRequestDto,
  ) {
    return this.deletion.requestDeletion(current.id, dto);
  }
}
