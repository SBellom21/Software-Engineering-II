import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { UserRole, UserStatus } from '@arriendos/api-types';
import { PrismaService } from '../../common/prisma/prisma.service';
import type { AuthUser } from '../interactions';

/**
 * Autenticación real por JWT Bearer.
 * Verifica el access token y recarga el usuario desde la DB (estado/rol
 * siempre frescos), dejando el MISMO contrato AuthUser que XUserIdGuard:
 * { id, role, status, verified, profileScore } para @CurrentUser.
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly jwt: JwtService,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context
      .switchToHttp()
      .getRequest<{ headers: Record<string, string | undefined>; user?: AuthUser }>();

    const [scheme, token] = (request.headers.authorization ?? '').split(' ');
    if (scheme !== 'Bearer' || !token) {
      throw new UnauthorizedException({
        title: 'No autenticado',
        detail: 'Header Authorization con esquema Bearer requerido.',
        code: 'AUTH_TOKEN_MISSING',
      });
    }

    let sub: string;
    try {
      const payload = await this.jwt.verifyAsync<{ sub: string }>(token);
      sub = payload.sub;
    } catch {
      throw new UnauthorizedException({
        title: 'No autenticado',
        detail: 'Token inválido o vencido.',
        code: 'AUTH_TOKEN_INVALID',
      });
    }

    let userId: bigint;
    try {
      userId = BigInt(sub);
    } catch {
      throw new UnauthorizedException({
        title: 'No autenticado',
        detail: 'Token inválido o vencido.',
        code: 'AUTH_TOKEN_INVALID',
      });
    }

    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      throw new UnauthorizedException({
        title: 'No autenticado',
        detail: 'Token inválido o vencido.',
        code: 'AUTH_TOKEN_INVALID',
      });
    }

    request.user = {
      id: user.id.toString(),
      role: user.role as UserRole,
      status: user.status as UserStatus,
      verified: user.verified,
      profileScore: user.profileScore,
    };
    return true;
  }
}
