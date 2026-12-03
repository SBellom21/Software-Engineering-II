import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { UserRole } from '@arriendos/api-types';
import type { AuthUser } from '../interactions';
import { ROLES_KEY } from './roles.decorator';

/**
 * Bloquea rutas según @Roles(...). Corre DESPUÉS de JwtAuthGuard:
 * si no hay usuario en la request, el 401 ya lo dio el guard de JWT.
 */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<UserRole[] | undefined>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!required || required.length === 0) {
      return true;
    }

    const request = context.switchToHttp().getRequest<{ user?: AuthUser }>();
    const user = request.user;
    if (!user) {
      throw new ForbiddenException({
        title: 'Prohibido',
        detail: 'No autenticado.',
        code: 'UNAUTHENTICATED',
      });
    }
    if (!required.includes(user.role)) {
      throw new ForbiddenException({
        title: 'Prohibido',
        detail: `Esta acción requiere rol ${required.join(' o ')}.`,
        code: 'AUTH_ROLE_FORBIDDEN',
      });
    }
    return true;
  }
}
