import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { UserRole, UserStatus } from '@arriendos/api-types';
import { PrismaService } from '../../../common/prisma/prisma.service';

export interface AuthUser {
  id: string;
  role: UserRole;
  status: UserStatus;
  verified: boolean;
  profileScore: number | null;
}

/**
 * Auth TEMPORAL, hoy solo la usa el módulo properties (fuera del alcance de
 * auth real). Lee el header x-user-id, carga el usuario y lo deja en la request.
 * Interactions ya usa JwtAuthGuard + @Roles (mismo contrato AuthUser).
 * Solo se activa fuera de producción.
 */
@Injectable()
export class XUserIdGuard implements CanActivate {
  constructor(private readonly prisma: PrismaService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (process.env.NODE_ENV === 'production') {
      throw new UnauthorizedException({
        title: 'No autenticado',
        detail: 'Autenticación no disponible en producción.',
        code: 'UNAUTHENTICATED',
      });
    }

    const request = context.switchToHttp().getRequest<{ headers: Record<string, string>; user?: AuthUser }>();
    const rawUserId = request.headers['x-user-id'];
    if (!rawUserId || !/^\d+$/.test(rawUserId)) {
      throw new UnauthorizedException({
        title: 'No autenticado',
        detail: 'Header x-user-id requerido.',
        code: 'UNAUTHENTICATED',
      });
    }

    const user = await this.prisma.user.findUnique({ where: { id: BigInt(rawUserId) } });
    if (!user) {
      throw new UnauthorizedException({
        title: 'No autenticado',
        detail: 'Usuario no encontrado.',
        code: 'UNAUTHENTICATED',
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
