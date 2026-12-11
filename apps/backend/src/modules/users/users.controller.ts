import { Controller, Get, UnauthorizedException, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { MeResponse, UserRole, UserStatus } from '@arriendos/api-types';
import { PrismaService } from '../../common/prisma/prisma.service';
import { JwtAuthGuard } from '../auth';
import { AuthUser, CurrentUser } from '../interactions';

@ApiTags('Users')
@ApiBearerAuth()
@Controller('users')
@UseGuards(JwtAuthGuard)
export class UsersController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('me')
  @ApiOperation({
    summary:
      'Perfil del usuario autenticado (sin datos sensibles). profileScore null = sin cuestionario (BR-19)',
  })
  async me(@CurrentUser() user: AuthUser): Promise<MeResponse> {
    // Select explícito: jamás se leen ni se devuelven passwordHash/tokenVersion.
    const row = await this.prisma.user.findUnique({
      where: { id: BigInt(user.id) },
      select: {
        id: true,
        email: true,
        fullName: true,
        role: true,
        status: true,
        verified: true,
        profileScore: true,
      },
    });
    if (!row) {
      throw new UnauthorizedException({
        title: 'No autenticado',
        detail: 'Token inválido o vencido.',
        code: 'AUTH_TOKEN_INVALID',
      });
    }
    return {
      id: row.id.toString(),
      email: row.email,
      fullName: row.fullName,
      role: row.role as UserRole,
      status: row.status as UserStatus,
      verified: row.verified,
      profileScore: row.profileScore,
    };
  }
}
