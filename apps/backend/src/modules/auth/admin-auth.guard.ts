import {
  applyDecorators,
  CanActivate,
  ExecutionContext,
  HttpStatus,
  Injectable,
  UseGuards,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ApiBearerAuth, ApiHeader } from '@nestjs/swagger';
import { DomainErrorCode } from '@arriendos/api-types';
import { DomainException } from '../../common/Exceptions/domain.exception';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuthenticatedUser } from './auth.guard';

@Injectable()
export class AdminMfaGuard implements CanActivate {
  constructor(
    private readonly jwt: JwtService,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const clientApp = String(request.headers['x-client-app'] ?? '');
    if (clientApp !== 'mobile-admin') {
      throw new DomainException(
        DomainErrorCode.AUTH_FORBIDDEN_ROLE,
        'Acceso permitido únicamente desde mobile-admin.',
        HttpStatus.FORBIDDEN,
        'Cliente no autorizado',
      );
    }

    const [scheme, token] = String(request.headers.authorization ?? '').split(' ');
    const payload = await this.jwt.verifyAsync(token ?? '').catch(() => null);
    if (
      scheme?.toLowerCase() !== 'bearer' ||
      payload?.typ !== 'admin_access' ||
      payload?.mfaVerified !== true ||
      payload?.role !== 'ADMIN'
    ) {
      throw new DomainException(
        DomainErrorCode.AUTH_MFA_REQUIRED,
        'Se requiere sesión ADMIN con verificación MFA vigente.',
        HttpStatus.UNAUTHORIZED,
        'MFA requerido',
      );
    }

    const user = await this.prisma.user.findUnique({ where: { id: BigInt(payload.sub) } });
    if (
      !user ||
      user.role !== 'ADMIN' ||
      user.status !== 'ACTIVE' ||
      user.anonymizedAt ||
      user.tokenVersion !== payload.tv
    ) {
      throw new DomainException(
        DomainErrorCode.AUTH_UNAUTHENTICATED,
        'La sesión administrativa fue revocada o expiró.',
        HttpStatus.UNAUTHORIZED,
        'No autenticado',
      );
    }

    request.user = {
      id: user.id,
      role: user.role,
      email: user.email,
      googleId: user.googleId,
      fullName: user.fullName,
      verified: user.verified,
    } satisfies AuthenticatedUser;
    return true;
  }
}

export function AdminAuth() {
  return applyDecorators(
    UseGuards(AdminMfaGuard),
    ApiBearerAuth(),
    ApiHeader({ name: 'X-Client-App', required: true, schema: { default: 'mobile-admin' } }),
  );
}
