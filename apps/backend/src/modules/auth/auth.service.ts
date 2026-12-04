import { HttpStatus, Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { DomainErrorCode } from '@arriendos/api-types';
import { User } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { createHash, randomBytes, randomUUID } from 'crypto';
import { OAuth2Client } from 'google-auth-library';
import { DomainException } from '../../common/Exceptions/domain.exception';
import { PrismaService } from '../../common/prisma/prisma.service';
import { LoginDto, RegisterDto, SelectRoleDto } from './auth.controller';

export const BCRYPT_ROUNDS = 12;
const SELECTION_TTL_SECONDS = 120;
const ACCESS_TTL_SECONDS = Number(process.env.JWT_ACCESS_TTL_SECONDS ?? 900);
const REFRESH_TTL_DAYS = Number(process.env.REFRESH_TOKEN_TTL_DAYS ?? 30);
const PUBLIC_ROLES = ['TENANT', 'LANDLORD'] as const;

export function secret(name: 'JWT_ACCESS_SECRET' | 'JWT_SELECTION_SECRET'): string {
  const value = process.env[name];
  if (!value || value.length < 32) {
    throw new Error(`${name} debe tener al menos 32 caracteres`);
  }
  return value;
}

export function toPublicView(user: User) {
  return {
    id: user.id.toString(),
    email: user.email,
    fullName: user.fullName,
    role: user.role,
    verified: user.verified,
    profileScore: user.profileScore,
  };
}

function parseIsoDate(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value) ? date : null;
}

function bogotaToday(now: Date = new Date()): string {
  return new Date(now.getTime() - 5 * 3600 * 1000).toISOString().slice(0, 10);
}

const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');

const invalidCredentials = () =>
  new DomainException(
    DomainErrorCode.AUTH_INVALID_CREDENTIALS,
    'Correo, contraseña o cuenta de Google incorrectos.',
    HttpStatus.UNAUTHORIZED,
    'Credenciales inválidas',
  );

const suspended = () =>
  new DomainException(
    DomainErrorCode.BR_21_ACCOUNT_SUSPENDED,
    'La cuenta está suspendida o bloqueada.',
    HttpStatus.FORBIDDEN,
    'Cuenta suspendida',
  );

@Injectable()
export class AuthService {
  private readonly google = new OAuth2Client();

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
  ) {}

  async register(dto: RegisterDto) {
    const birthDate = parseIsoDate(dto.birthDate);
    const today = bogotaToday();
    if (!birthDate || dto.birthDate > today) {
      throw new DomainException(
        DomainErrorCode.VALIDATION_ERROR,
        'birthDate no es una fecha válida.',
        HttpStatus.BAD_REQUEST,
        'Solicitud inválida',
      );
    }

    const eighteenth = `${Number(dto.birthDate.slice(0, 4)) + 18}${dto.birthDate.slice(4)}`;
    if (eighteenth > today) {
      throw new DomainException(
        DomainErrorCode.BR_27_UNDERAGE_USER,
        'Debes tener al menos 18 años para registrarte.',
        HttpStatus.UNPROCESSABLE_ENTITY,
        'Edad mínima no cumplida',
      );
    }

    let googleId: string | null = null;
    if (dto.googleIdToken) {
      const google = await this.verifyGoogle(dto.googleIdToken);
      if (google.email !== dto.email) {
        throw new DomainException(
          DomainErrorCode.VALIDATION_ERROR,
          'El correo no coincide con el de la cuenta de Google.',
          HttpStatus.BAD_REQUEST,
          'Solicitud inválida',
        );
      }
      googleId = google.googleId;
    }

    const existing = await this.prisma.user.findMany({
      where: {
        anonymizedAt: null,
        OR: [
          { email: { equals: dto.email, mode: 'insensitive' } },
          ...(googleId ? [{ googleId }] : []),
        ],
      },
      select: { role: true },
    });

    if (existing.some((user) => user.role === dto.role || user.role === 'ADMIN')) {
      throw new DomainException(
        DomainErrorCode.BR_29_DUPLICATE_ROLE_ACCOUNT,
        `Ya existe una cuenta ${dto.role} con este correo o cuenta de Google.`,
        HttpStatus.CONFLICT,
        'Cuenta duplicada',
      );
    }

    const user = await this.prisma.user.create({
      data: {
        email: dto.email,
        fullName: dto.fullName.trim(),
        birthDate,
        role: dto.role,
        passwordHash: dto.password ? await bcrypt.hash(dto.password, BCRYPT_ROUNDS) : null,
        googleId,
        privacyPolicyVersion: dto.privacyPolicyVersion,
        acceptedAt: new Date(),
      },
    });
    return this.authenticated(user);
  }

  async login(dto: LoginDto) {
    let accounts: User[];
    if (dto.googleIdToken) {
      const { googleId } = await this.verifyGoogle(dto.googleIdToken);
      accounts = await this.prisma.user.findMany({
        where: { googleId, role: { in: [...PUBLIC_ROLES] }, anonymizedAt: null },
      });
    } else {
      const candidates = await this.prisma.user.findMany({
        where: {
          email: { equals: dto.email, mode: 'insensitive' },
          role: { in: [...PUBLIC_ROLES] },
          anonymizedAt: null,
        },
      });
      accounts = [];
      for (const user of candidates) {
        if (user.passwordHash && (await bcrypt.compare(dto.password ?? '', user.passwordHash))) {
          accounts.push(user);
        }
      }
    }

    if (accounts.length === 0) throw invalidCredentials();
    const active = accounts.filter((user) => user.status === 'ACTIVE');
    if (active.length === 0) throw suspended();
    if (active.length === 1) return this.authenticated(active[0]!);

    const selectionToken = await this.jwt.signAsync(
      { accounts: active.map((user) => user.id.toString()), typ: 'account_selection' },
      { secret: secret('JWT_SELECTION_SECRET'), expiresIn: SELECTION_TTL_SECONDS },
    );
    return {
      status: 'ACCOUNT_SELECTION_REQUIRED' as const,
      selectionToken,
      expiresIn: SELECTION_TTL_SECONDS,
      accounts: active.map((user) => ({ role: user.role, fullName: user.fullName })),
    };
  }

  async selectRole(dto: SelectRoleDto) {
    const payload = await this.jwt
      .verifyAsync(dto.selectionToken, { secret: secret('JWT_SELECTION_SECRET') })
      .catch(() => null);
    const ids: string[] = payload?.typ === 'account_selection' ? payload.accounts : [];
    const chosen = await this.prisma.user.findFirst({
      where: { id: { in: ids.map((id) => BigInt(id)) }, role: dto.role, anonymizedAt: null },
    });
    if (!chosen) {
      throw new DomainException(
        DomainErrorCode.AUTH_SELECTION_TOKEN_INVALID,
        'El token de selección es inválido, expiró (120 s) o no incluye ese rol.',
        HttpStatus.UNAUTHORIZED,
        'Token de selección inválido',
      );
    }
    if (chosen.status !== 'ACTIVE') throw suspended();
    return this.authenticated(chosen);
  }

  async refresh(refreshToken: string) {
    const stored = await this.prisma.refreshToken.findUnique({
      where: { tokenHash: sha256(refreshToken) },
      include: { user: true },
    });
    if (!stored) throw this.invalidRefresh();
    if (stored.revokedAt) {
      await this.revokeFamily(stored.familyId);
      throw this.reused();
    }
    if (stored.expiresAt <= new Date() || stored.user.anonymizedAt) throw this.invalidRefresh();
    if (stored.user.status !== 'ACTIVE') {
      await this.revokeFamily(stored.familyId);
      throw suspended();
    }

    const { count } = await this.prisma.refreshToken.updateMany({
      where: { id: stored.id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    if (count === 0) {
      await this.revokeFamily(stored.familyId);
      throw this.reused();
    }
    return this.issueTokens(stored.user, stored.familyId);
  }

  async logout(refreshToken: string): Promise<void> {
    const stored = await this.prisma.refreshToken.findUnique({
      where: { tokenHash: sha256(refreshToken) },
    });
    if (stored) await this.revokeFamily(stored.familyId);
  }

  async revokeAllForUser(userId: bigint): Promise<void> {
    await this.prisma.$transaction([
      this.prisma.user.update({ where: { id: userId }, data: { tokenVersion: { increment: 1 } } }),
      this.prisma.refreshToken.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
    ]);
  }

  private async authenticated(user: User) {
    const tokens = await this.issueTokens(user);
    return { status: 'AUTHENTICATED' as const, user: toPublicView(user), ...tokens };
  }

  private async issueTokens(user: User, familyId: string = randomUUID()) {
    const refreshToken = randomBytes(48).toString('base64url');
    await this.prisma.refreshToken.create({
      data: {
        userId: user.id,
        tokenHash: sha256(refreshToken),
        familyId,
        expiresAt: new Date(Date.now() + REFRESH_TTL_DAYS * 24 * 3600 * 1000),
      },
    });
    const accessToken = await this.jwt.signAsync(
      { sub: user.id.toString(), role: user.role, tv: user.tokenVersion, typ: 'access' },
      { expiresIn: ACCESS_TTL_SECONDS },
    );
    return {
      accessToken,
      refreshToken,
      tokenType: 'Bearer' as const,
      expiresIn: ACCESS_TTL_SECONDS,
    };
  }

  private async revokeFamily(familyId: string) {
    await this.prisma.refreshToken.updateMany({
      where: { familyId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  private reused() {
    return new DomainException(
      DomainErrorCode.AUTH_REFRESH_TOKEN_REUSED,
      'Por seguridad se cerraron todas las sesiones de este dispositivo. Inicia sesión de nuevo.',
      HttpStatus.UNAUTHORIZED,
      'Reúso de refresh token detectado',
    );
  }

  private invalidRefresh() {
    return new DomainException(
      DomainErrorCode.AUTH_REFRESH_TOKEN_INVALID,
      'El refresh token no existe, expiró o fue revocado. Inicia sesión de nuevo.',
      HttpStatus.UNAUTHORIZED,
      'Refresh token inválido',
    );
  }

  private async verifyGoogle(idToken: string) {
    const audience = (process.env.GOOGLE_OAUTH_CLIENT_ID ?? '')
      .split(',')
      .map((id) => id.trim())
      .filter(Boolean);
    if (audience.length > 0) {
      const payload = await this.google
        .verifyIdToken({ idToken, audience })
        .then((ticket) => ticket.getPayload())
        .catch(() => undefined);
      if (payload?.sub && payload.email && payload.email_verified) {
        return { googleId: payload.sub, email: payload.email.toLowerCase() };
      }
    }
    throw new DomainException(
      DomainErrorCode.AUTH_GOOGLE_TOKEN_INVALID,
      'No fue posible verificar el googleIdToken (o GOOGLE_OAUTH_CLIENT_ID no está configurado).',
      HttpStatus.UNAUTHORIZED,
      'Token de Google inválido',
    );
  }
}
