import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import { AuthUser } from './x-user-id.guard';

/**
 * Devuelve el usuario dejado por XUserIdGuard.
 * TODO: cuando exista JwtAuthGuard real, este decorator no cambia (misma forma).
 */
export const CurrentUser = createParamDecorator(
  (_data: unknown, context: ExecutionContext): AuthUser => {
    const request = context.switchToHttp().getRequest<{ user: AuthUser }>();
    return request.user;
  },
);
