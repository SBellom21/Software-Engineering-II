import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { UserRole, UserStatus } from '@arriendos/api-types';
import { PrismaService } from '../../common/prisma/prisma.service';
import type { AuthUser } from '../interactions';

/**
 * Autenticación real por JWT Bearer.
 * Verifica el access token, recarga el usuario desde la DB (estado/rol/tokenVersion
 * siempre frescos) y deja el MISMO contrato AuthUser que XUserIdGuard:
 * { id, role, status, verified, profileScore } para @CurrentUser.
 * Rechaza cuentas SUSPENDED/BLOCKED (403 BR_21) y tokens con una tokenVersion
 * distinta a users.token_version (401 AUTH_TOKEN_INVALID).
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

    let payload: { sub: string; tokenVersion?: number };
    try {
      payload = await this.jwt.verifyAsync<{ sub: string; tokenVersion?: number }>(token);
    } catch {
      throw new UnauthorizedException({
        title: 'No autenticado',
        detail: 'Token inválido o vencido.',
        code: 'AUTH_TOKEN_INVALID',
      });
    }

    let userId: bigint;
    try {
      userId = BigInt(payload.sub);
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

    if (payload.tokenVersion !== user.tokenVersion) {
      throw new UnauthorizedException({
        title: 'No autenticado',
        detail: 'Token inválido o vencido.',
        code: 'AUTH_TOKEN_INVALID',
      });
    }

    if (user.status === 'SUSPENDED' || user.status === 'BLOCKED') {
      throw new ForbiddenException({
        title: 'Cuenta suspendida',
        detail: 'La cuenta no está activa y no puede interactuar.',
        code: 'BR_21_ACCOUNT_SUSPENDED',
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
