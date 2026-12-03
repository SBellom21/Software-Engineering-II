import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { UserRole } from '@arriendos/api-types';
import { ROLES_KEY } from './roles.decorator';
import { RolesGuard } from './roles.guard';

describe('RolesGuard', () => {
  let guard: RolesGuard;
  let reflector: { getAllAndOverride: jest.Mock };

  const contextFor = (user?: { role: UserRole }) => {
    const request = { user };
    return {
      context: {
        switchToHttp: () => ({ getRequest: () => request }),
        getHandler: () => ({}),
        getClass: () => ({}),
      } as unknown as ExecutionContext,
      request,
    };
  };

  beforeEach(() => {
    reflector = { getAllAndOverride: jest.fn() };
    guard = new RolesGuard(reflector as never);
  });

  it('sin @Roles la ruta queda abierta (el guard de JWT decide)', () => {
    reflector.getAllAndOverride.mockReturnValue(undefined);
    const { context } = contextFor();

    expect(guard.canActivate(context)).toBe(true);
    expect(reflector.getAllAndOverride).toHaveBeenCalledWith(ROLES_KEY, [expect.anything(), expect.anything()]);
  });

  it('rol coincide => pasa', () => {
    reflector.getAllAndOverride.mockReturnValue([UserRole.TENANT]);
    const { context } = contextFor({ role: UserRole.TENANT });

    expect(guard.canActivate(context)).toBe(true);
  });

  it('rol distinto => 403 AUTH_ROLE_FORBIDDEN', () => {
    reflector.getAllAndOverride.mockReturnValue([UserRole.TENANT]);
    const { context } = contextFor({ role: UserRole.LANDLORD });

    expect(() => guard.canActivate(context)).toThrow(ForbiddenException);
    try {
      guard.canActivate(context);
    } catch (error) {
      expect((error as ForbiddenException).getStatus()).toBe(403);
      expect((error as ForbiddenException).getResponse()).toMatchObject({
        code: 'AUTH_ROLE_FORBIDDEN',
      });
    }
  });

  it('con @Roles pero sin usuario en la request => 403 (el 401 lo dio JwtAuthGuard)', () => {
    reflector.getAllAndOverride.mockReturnValue([UserRole.LANDLORD]);
    const { context } = contextFor(undefined);

    try {
      guard.canActivate(context);
      throw new Error('no debería pasar');
    } catch (error) {
      expect(error).toBeInstanceOf(ForbiddenException);
      expect((error as ForbiddenException).getResponse()).toMatchObject({
        code: 'UNAUTHENTICATED',
      });
    }
  });
});
