import { Controller, Get } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { notFound } from '../../common/helpers';
import { PrismaService } from '../../common/prisma/prisma.service';
import { Auth, AuthenticatedUser, CurrentUser } from '../auth/auth.guard';
import { toPublicView } from '../auth/auth.service';

@ApiTags('Users')
@Controller('users')
export class UsersController {
  constructor(private readonly prisma: PrismaService) {}

  /** GET /users/me: perfil de la cuenta autenticada. */
  @Get('me')
  @Auth()
  async me(@CurrentUser() current: AuthenticatedUser) {
    const user = await this.prisma.user.findFirst({
      where: { id: current.id, anonymizedAt: null },
    });
    if (!user) throw notFound('La cuenta no existe.');
    return toPublicView(user);
  }
}
