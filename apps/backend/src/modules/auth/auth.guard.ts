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
import { DomainException } from '../../common/Exceptions/domain.exception';
import { PrismaService } from '../../common/prisma/prisma.service';

export interface AuthenticatedUser {
  id: bigint;
  role: UserRole;
  email: string;
  googleId: string | null;
  fullName: string;
  verified: boolean;
}

const ROLES_KEY = 'auth:roles';

export const Roles = (...roles: UserRole[]) => SetMetadata(ROLES_KEY, roles);

export function Auth(...roles: UserRole[]) {
  return applyDecorators(UseGuards(JwtAuthGuard, RolesGuard), Roles(...roles), ApiBearerAuth());
}

export const CurrentUser = createParamDecorator(
  (_data: unknown, context: ExecutionContext): AuthenticatedUser =>
    context.switchToHttp().getRequest().user,
);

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
      throw new DomainException(
        DomainErrorCode.AUTH_UNAUTHENTICATED,
        'Falta el token de acceso o es inválido/expiró.',
        HttpStatus.UNAUTHORIZED,
        'No autenticado',
      );
    }

    const user = await this.prisma.user.findUnique({ where: { id: BigInt(payload.sub) } });
    if (
      !user ||
      user.anonymizedAt ||
      user.tokenVersion !== payload.tv ||
      user.role !== payload.role
    ) {
      throw new DomainException(
        DomainErrorCode.AUTH_UNAUTHENTICATED,
        'La sesión fue revocada.',
        HttpStatus.UNAUTHORIZED,
        'No autenticado',
      );
    }
    if (user.status !== 'ACTIVE') {
      throw new DomainException(
        DomainErrorCode.BR_21_ACCOUNT_SUSPENDED,
        'La cuenta está suspendida o bloqueada.',
        HttpStatus.FORBIDDEN,
        'Cuenta suspendida',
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
    throw new DomainException(
      DomainErrorCode.AUTH_FORBIDDEN_ROLE,
      `Esta operación requiere uno de los roles: ${roles.join(', ')}.`,
      HttpStatus.FORBIDDEN,
      'Rol no autorizado',
    );
  }
}
