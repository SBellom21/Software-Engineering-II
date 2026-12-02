import { HttpStatus, Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { DomainErrorCode } from '@arriendos/api-types';
import { User } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { createHash, randomBytes, randomUUID } from 'crypto';
import { OAuth2Client } from 'google-auth-library';
import { AuthErrorCode } from '../../common/errors/domain-exception';
import { bogotaToday, fail, parseIsoDate } from '../../common/helpers';
import { PrismaService } from '../../common/prisma/prisma.service';
import { LoginDto, RegisterDto, SelectRoleDto } from './auth.controller';

export const BCRYPT_ROUNDS = 12; // RNF-02
const SELECTION_TTL_SECONDS = 120; // AccountSelectionToken (RF-01)
const ACCESS_TTL_SECONDS = Number(process.env.JWT_ACCESS_TTL_SECONDS ?? 900);
const REFRESH_TTL_DAYS = Number(process.env.REFRESH_TOKEN_TTL_DAYS ?? 30);
const PUBLIC_ROLES = ['TENANT', 'LANDLORD'] as const; // BR-02

/** Lee un secreto obligatorio; el backend no arranca si falta (ver AuthModule). */
export function secret(name: 'JWT_ACCESS_SECRET' | 'JWT_SELECTION_SECRET'): string {
  const value = process.env[name];
  if (!value || value.length < 32) throw new Error(`${name} debe tener al menos 32 caracteres`);
  return value;
}

/** Datos públicos de una cuenta (sin hash, sin MFA). */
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

const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');

const invalidCredentials = () =>
  fail(
    HttpStatus.UNAUTHORIZED,
    DomainErrorCode.AUTH_INVALID_CREDENTIALS,
    'Credenciales inválidas',
    'Correo, contraseña o cuenta de Google incorrectos.',
  );

const suspended = () =>
  fail(
    HttpStatus.FORBIDDEN,
    DomainErrorCode.BR_21_ACCOUNT_SUSPENDED,
    'Cuenta suspendida',
    'La cuenta está suspendida o bloqueada.',
  );

@Injectable()
export class AuthService {
  private readonly google = new OAuth2Client();

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
  ) {}

  /** POST /auth/register: rol previo (BR-02), mayor de 18 (BR-27), único por (email, rol) (BR-29). */
  async register(dto: RegisterDto) {
    const birthDate = parseIsoDate(dto.birthDate);
    const today = bogotaToday();
    if (!birthDate || dto.birthDate > today) {
      throw fail(
        HttpStatus.BAD_REQUEST,
        DomainErrorCode.VALIDATION_ERROR,
        'Solicitud inválida',
        'birthDate no es una fecha válida.',
      );
    }
    // Cumple 18 el mismo día y mes, 18 años después (comparación de fechas 'YYYY-MM-DD').
    const eighteenth = `${Number(dto.birthDate.slice(0, 4)) + 18}${dto.birthDate.slice(4)}`;
    if (eighteenth > today) {
      throw fail(
        HttpStatus.UNPROCESSABLE_ENTITY,
        DomainErrorCode.BR_27_UNDERAGE_USER,
        'Edad mínima no cumplida',
        'Debes tener al menos 18 años para registrarte.',
      );
    }

    let googleId: string | null = null;
    if (dto.googleIdToken) {
      const google = await this.verifyGoogle(dto.googleIdToken);
      if (google.email !== dto.email) {
        throw fail(
          HttpStatus.BAD_REQUEST,
          DomainErrorCode.VALIDATION_ERROR,
          'Solicitud inválida',
          'El correo no coincide con el de la cuenta de Google.',
        );
      }
      googleId = google.googleId;
    }

    // BR-29: una cuenta por rol con el mismo correo o la misma cuenta de Google. Un correo ADMIN no se reutiliza.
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
      throw fail(
        HttpStatus.CONFLICT,
        DomainErrorCode.BR_29_DUPLICATE_ROLE_ACCOUNT,
        'Cuenta duplicada',
        `Ya existe una cuenta ${dto.role} con este correo o cuenta de Google.`,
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

  /** POST /auth/login: con 1 cuenta entrega tokens; con 2 (TENANT + LANDLORD) un AccountSelectionToken. */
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
        if (user.passwordHash && (await bcrypt.compare(dto.password ?? '', user.passwordHash)))
          accounts.push(user);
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

  /** POST /auth/select-role: canjea el AccountSelectionToken por los tokens del rol elegido. */
  async selectRole(dto: SelectRoleDto) {
    const payload = await this.jwt
      .verifyAsync(dto.selectionToken, { secret: secret('JWT_SELECTION_SECRET') })
      .catch(() => null);
    const ids: string[] = payload?.typ === 'account_selection' ? payload.accounts : [];
    const chosen = await this.prisma.user.findFirst({
      where: { id: { in: ids.map((id) => BigInt(id)) }, role: dto.role, anonymizedAt: null },
    });
    if (!chosen) {
      throw fail(
        HttpStatus.UNAUTHORIZED,
        AuthErrorCode.AUTH_SELECTION_TOKEN_INVALID,
        'Token de selección inválido',
        'El token de selección es inválido, expiró (120 s) o no incluye ese rol.',
      );
    }
    if (chosen.status !== 'ACTIVE') throw suspended();
    return this.authenticated(chosen);
  }

  /** POST /auth/refresh: rota el refresh token. Si llega uno ya usado (reúso) se revoca toda la familia. */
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

    // Se marca como usado solo si nadie lo usó antes: si dos peticiones llegan con el mismo token,
    // la segunda no actualiza nada y se trata como reúso.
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

  /** POST /auth/logout: revoca la familia del refresh token (no revela si existía). */
  async logout(refreshToken: string): Promise<void> {
    const stored = await this.prisma.refreshToken.findUnique({
      where: { tokenHash: sha256(refreshToken) },
    });
    if (stored) await this.revokeFamily(stored.familyId);
  }

  /** Cierra TODAS las sesiones de un usuario (moderación BR-21, Tomás). */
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

  /** Access token JWT corto + refresh token opaco (en BD solo se guarda su SHA-256). */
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
    return fail(
      HttpStatus.UNAUTHORIZED,
      AuthErrorCode.AUTH_REFRESH_TOKEN_REUSED,
      'Reúso de refresh token detectado',
      'Por seguridad se cerraron todas las sesiones de este dispositivo. Inicia sesión de nuevo.',
    );
  }

  private invalidRefresh() {
    return fail(
      HttpStatus.UNAUTHORIZED,
      AuthErrorCode.AUTH_REFRESH_TOKEN_INVALID,
      'Refresh token inválido',
      'El refresh token no existe, expiró o fue revocado. Inicia sesión de nuevo.',
    );
  }

  /** Verifica el googleIdToken con google-auth-library (firma, audiencia, expiración y correo verificado). */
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
    throw fail(
      HttpStatus.UNAUTHORIZED,
      AuthErrorCode.AUTH_GOOGLE_TOKEN_INVALID,
      'Token de Google inválido',
      'No fue posible verificar el googleIdToken (o GOOGLE_OAUTH_CLIENT_ID no está configurado).',
    );
  }
}
