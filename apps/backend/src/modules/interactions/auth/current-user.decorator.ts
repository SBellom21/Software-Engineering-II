import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import { AuthUser } from './x-user-id.guard';

/**
 * Devuelve el usuario dejado por el guard activo (JwtAuthGuard en interactions,
 * XUserIdGuard en properties): mismo contrato AuthUser en ambos.
 */
export const CurrentUser = createParamDecorator(
  (_data: unknown, context: ExecutionContext): AuthUser => {
    const request = context.switchToHttp().getRequest<{ user: AuthUser }>();
    return request.user;
  },
);
