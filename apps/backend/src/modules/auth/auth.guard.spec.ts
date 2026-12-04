import { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { UserRole } from '@prisma/client';
import { DomainException } from '../../common/Exceptions/domain.exception';
import { PrismaService } from '../../common/prisma/prisma.service';
import { JwtAuthGuard, RolesGuard } from './auth.guard';

describe('Auth Guards', () => {
  const makeContext = (headers: Record<string, string>, user?: unknown): ExecutionContext =>
    ({
      switchToHttp: () => ({
        getRequest: () => ({ headers, user }),
      }),
      getHandler: () => ({}),
      getClass: () => ({}),
    }) as unknown as ExecutionContext;

  it('JwtAuthGuard rechaza petición sin Bearer token', async () => {
    const guard = new JwtAuthGuard(new JwtService({ secret: 'a'.repeat(32) }), {} as PrismaService);
    await expect(guard.canActivate(makeContext({}))).rejects.toBeInstanceOf(DomainException);
  });

  it('JwtAuthGuard rechaza cuenta suspendida (BR-21)', async () => {
    const jwt = new JwtService({ secret: 'a'.repeat(32) });
    const token = await jwt.signAsync({ sub: '1', role: 'TENANT', tv: 1, typ: 'access' });
    const prisma = {
      user: {
        findUnique: jest.fn().mockResolvedValue({
          id: 1n,
          role: 'TENANT',
          tokenVersion: 1,
          anonymizedAt: null,
          status: 'SUSPENDED',
        }),
      },
    } as unknown as PrismaService;

    const guard = new JwtAuthGuard(jwt, prisma);
    await expect(
      guard.canActivate(makeContext({ authorization: `Bearer ${token}` })),
    ).rejects.toBeInstanceOf(DomainException);
  });

  it('RolesGuard permite rol autorizado y rechaza rol distinto', () => {
    const reflector = {
      getAllAndOverride: jest.fn().mockReturnValue([UserRole.LANDLORD]),
    } as unknown as Reflector;
    const guard = new RolesGuard(reflector);

    expect(guard.canActivate(makeContext({}, { role: UserRole.LANDLORD }))).toBe(true);
    expect(() => guard.canActivate(makeContext({}, { role: UserRole.TENANT }))).toThrow(
      DomainException,
    );
  });
});
