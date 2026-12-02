import {
  applyDecorators,
  CanActivate,
  createParamDecorator,
  ExecutionContext,
  HttpStatus,
  Injectable,
  SetMetadata,
  UseGuards,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { ApiBearerAuth } from '@nestjs/swagger';
import { DomainErrorCode } from '@arriendos/api-types';
import { UserRole } from '@prisma/client';
import { AuthErrorCode } from '../../common/errors/domain-exception';
import { fail } from '../../common/helpers';
import { PrismaService } from '../../common/prisma/prisma.service';

/** Usuario autenticado que JwtAuthGuard deja en request.user. */
export interface AuthenticatedUser {
  id: bigint;
  role: UserRole;
  email: string;
  googleId: string | null;
  fullName: string;
  verified: boolean;
}

const ROLES_KEY = 'auth:roles';

/** Restringe una ruta a ciertos roles (requiere JwtAuthGuard + RolesGuard). */
export const Roles = (...roles: UserRole[]) => SetMetadata(ROLES_KEY, roles);

/** Atajo: @Auth() exige sesión; @Auth('LANDLORD') además exige ese rol. */
export function Auth(...roles: UserRole[]) {
  return applyDecorators(UseGuards(JwtAuthGuard, RolesGuard), Roles(...roles), ApiBearerAuth());
}

/** Inyecta el usuario autenticado en el handler. */
export const CurrentUser = createParamDecorator(
  (_data: unknown, context: ExecutionContext): AuthenticatedUser =>
    context.switchToHttp().getRequest().user,
);

/**
 * Valida el access token (Bearer) y que la cuenta siga activa con el mismo token_version.
 * Consultar la BD en cada petición permite revocar sesiones al instante (BR-21).
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly jwt: JwtService,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const [scheme, token] = String(request.headers.authorization ?? '').split(' ');
    const payload = await this.jwt.verifyAsync(token ?? '').catch(() => null);
    if (scheme?.toLowerCase() !== 'bearer' || payload?.typ !== 'access') {
      throw unauthenticated('Falta el token de acceso o es inválido/expiró.');
    }

    const user = await this.prisma.user.findUnique({ where: { id: BigInt(payload.sub) } });
    if (
      !user ||
      user.anonymizedAt ||
      user.tokenVersion !== payload.tv ||
      user.role !== payload.role
    ) {
      throw unauthenticated('La sesión fue revocada.');
    }
    if (user.status !== 'ACTIVE') {
      throw fail(
        HttpStatus.FORBIDDEN,
        DomainErrorCode.BR_21_ACCOUNT_SUSPENDED,
        'Cuenta suspendida',
        'La cuenta está suspendida o bloqueada.',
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

/** Se ejecuta después de JwtAuthGuard. Sin @Roles() deja pasar a cualquier usuario autenticado. */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const roles = this.reflector.getAllAndOverride<UserRole[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    const user: AuthenticatedUser | undefined = context.switchToHttp().getRequest().user;
    if (!roles?.length || (user && roles.includes(user.role))) return true;
    throw fail(
      HttpStatus.FORBIDDEN,
      AuthErrorCode.AUTH_FORBIDDEN_ROLE,
      'Rol no autorizado',
      `Esta operación requiere uno de los roles: ${roles.join(', ')}.`,
    );
  }
}

function unauthenticated(detail: string) {
  return fail(
    HttpStatus.UNAUTHORIZED,
    AuthErrorCode.AUTH_UNAUTHENTICATED,
    'No autenticado',
    detail,
  );
}
