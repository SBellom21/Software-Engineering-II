import { JwtService } from '@nestjs/jwt';
import { AuthTokens } from '@arriendos/api-types';
import { Injectable, UnauthorizedException } from '@nestjs/common';
import { createHash, randomBytes, randomUUID } from 'crypto';
import { PrismaService } from '../../common/prisma/prisma.service';

const ACCESS_TTL_SECONDS = Number(process.env.JWT_ACCESS_TTL_SECONDS ?? 900);
const REFRESH_TTL_SECONDS = Number(process.env.JWT_REFRESH_TTL_SECONDS ?? 60 * 60 * 24 * 7);

export interface TokenUser {
  id: string;
  role: string;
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

@Injectable()
export class TokenService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
  ) {}

  /** Access JWT corto + refresh aleatorio guardado como hash (nunca en claro). */
  async issuePair(user: TokenUser, db: PrismaService = this.prisma): Promise<AuthTokens> {
    const accessToken = await this.jwt.signAsync({ sub: user.id, role: user.role });
    const refreshToken = randomBytes(32).toString('base64url');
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
   */
  async rotate(rawToken: string, db: PrismaService = this.prisma): Promise<AuthTokens> {
    const stored = await db.refreshToken.findUnique({
      where: { tokenHash: sha256(rawToken) },
      include: { user: { select: { id: true, role: true } } },
    });
    if (!stored || stored.revokedAt || stored.expiresAt.getTime() <= Date.now()) {
      invalidRefresh();
    }

    await db.refreshToken.update({
      where: { id: stored.id },
      data: { revokedAt: new Date() },
    });

    const accessToken = await this.jwt.signAsync({
      sub: stored.userId.toString(),
      role: stored.user.role,
    });
    const refreshToken = randomBytes(32).toString('base64url');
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
}
