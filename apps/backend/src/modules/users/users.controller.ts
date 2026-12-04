import { Controller, Get, HttpStatus } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { DomainErrorCode } from '@arriendos/api-types';
import { DomainException } from '../../common/Exceptions/domain.exception';
import { PrismaService } from '../../common/prisma/prisma.service';
import { Auth, AuthenticatedUser, CurrentUser } from '../auth/auth.guard';
import { toPublicView } from '../auth/auth.service';

@ApiTags('Users')
@Controller('users')
export class UsersController {
  constructor(private readonly prisma: PrismaService) {}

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
}
