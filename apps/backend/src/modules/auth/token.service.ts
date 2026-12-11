import { JwtService } from '@nestjs/jwt';
import { AuthTokens } from '@arriendos/api-types';
import { ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { createHash, randomBytes, randomUUID } from 'crypto';
import { PrismaService } from '../../common/prisma/prisma.service';

const ACCESS_TTL_SECONDS = Number(process.env.JWT_ACCESS_TTL_SECONDS ?? 900);
const REFRESH_TTL_SECONDS = Number(process.env.JWT_REFRESH_TTL_SECONDS ?? 60 * 60 * 24 * 7);

export interface TokenUser {
  id: string;
  role: string;
  tokenVersion: number;
}

function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

function invalidRefresh(): never {
  throw new UnauthorizedException({
    title: 'No autenticado',
    detail: 'Refresh token inválido, expirado o ya usado.',
    code: 'AUTH_REFRESH_INVALID',
  });
}

function suspended(): never {
  throw new ForbiddenException({
    title: 'Cuenta suspendida',
    detail: 'La cuenta no está activa y no puede usar su sesión.',
    code: 'BR_21_ACCOUNT_SUSPENDED',
  });
}

@Injectable()
export class TokenService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
  ) {}

  /**
   * Access JWT corto + refresh aleatorio guardado como hash (nunca en claro).
   * Ambos llevan tokenVersion: si users.token_version cambia, dejan de servir.
   * El refresh viaja como "<version>.<aleatorio>" para poder compararlo en rotate.
   */
  async issuePair(user: TokenUser, db: PrismaService = this.prisma): Promise<AuthTokens> {
    const accessToken = await this.jwt.signAsync({
      sub: user.id,
      role: user.role,
      tokenVersion: user.tokenVersion,
    });
    const refreshToken = `${user.tokenVersion}.${randomBytes(32).toString('base64url')}`;
    await db.refreshToken.create({
      data: {
        userId: BigInt(user.id),
        tokenHash: sha256(refreshToken),
        familyId: randomUUID(),
        expiresAt: new Date(Date.now() + REFRESH_TTL_SECONDS * 1000),
      },
    });
    return {
      accessToken,
      refreshToken,
      tokenType: 'Bearer',
      expiresIn: ACCESS_TTL_SECONDS,
    };
  }

  /**
   * Rotación simple: cada uso revoca el token anterior (revokedAt) y emite otro
   * con la MISMA familyId. Sin detección de reúso por familia (fuera de alcance).
   * Rechaza refresh de cuentas SUSPENDED/BLOCKED (403 BR_21) y con una
   * tokenVersion distinta a la actual (401 AUTH_REFRESH_INVALID).
   */
  async rotate(rawToken: string, db: PrismaService = this.prisma): Promise<AuthTokens> {
    const separator = rawToken.indexOf('.');
    if (separator <= 0) {
      invalidRefresh();
    }
    const presentedVersion = rawToken.slice(0, separator);

    const stored = await db.refreshToken.findUnique({
      where: { tokenHash: sha256(rawToken) },
      include: { user: { select: { id: true, role: true, status: true, tokenVersion: true } } },
    });
    if (!stored || stored.revokedAt || stored.expiresAt.getTime() <= Date.now()) {
      invalidRefresh();
    }
    if (String(stored.user.tokenVersion) !== presentedVersion) {
      invalidRefresh();
    }
    if (stored.user.status === 'SUSPENDED' || stored.user.status === 'BLOCKED') {
      suspended();
    }

    await db.refreshToken.update({
      where: { id: stored.id },
      data: { revokedAt: new Date() },
    });

    const accessToken = await this.jwt.signAsync({
      sub: stored.userId.toString(),
      role: stored.user.role,
      tokenVersion: stored.user.tokenVersion,
    });
    const refreshToken = `${stored.user.tokenVersion}.${randomBytes(32).toString('base64url')}`;
    await db.refreshToken.create({
      data: {
        userId: stored.userId,
        tokenHash: sha256(refreshToken),
        familyId: stored.familyId,
        expiresAt: new Date(Date.now() + REFRESH_TTL_SECONDS * 1000),
      },
    });
    return {
      accessToken,
      refreshToken,
      tokenType: 'Bearer',
      expiresIn: ACCESS_TTL_SECONDS,
    };
  }

  /**
   * POST /auth/logout: revoca el refresh token presentado si pertenece al
   * usuario autenticado. Idempotente y opaca: un token desconocido, ajeno o
   * ya revocado produce exactamente el mismo resultado (updateMany con
   * count 0), así que la respuesta nunca revela si el token existía.
   */
  async revoke(rawToken: string, userId: string, db: PrismaService = this.prisma): Promise<void> {
    await db.refreshToken.updateMany({
      where: { tokenHash: sha256(rawToken), userId: BigInt(userId), revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }
}
