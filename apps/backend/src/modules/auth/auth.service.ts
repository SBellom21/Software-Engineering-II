import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import {
  AuthTokens,
  LoginDto,
  LogoutDto,
  PublicRegisterRole,
  RefreshDto,
  RegisterDto,
  RegisterResponse,
} from '@arriendos/api-types';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../../common/prisma/prisma.service';
import { TokenService } from './token.service';

/** BR-27: factor 12 (PLAN_RELEASES). */
const BCRYPT_ROUNDS = 12;
const MIN_AGE = 18;

/**
 * Hash bcrypt de un valor descartable: si el email no existe se compara
 * contra esto para que el tiempo de respuesta no delate la cuenta.
 */
const DUMMY_HASH = '$2b$12$wK7iiewjBA3S0TGonK7qXOComs.PmZkYDmyFxVelfIrv47MbtgUBK';

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tokens: TokenService,
  ) {}

  private raise(status: HttpStatus, code: string, title: string, detail: string): never {
    throw new HttpException({ title, detail, code }, status);
  }

  /**
   * POST /auth/register. BR-02: el rol llega elegido (TENANT|LANDLORD, nunca
   * ADMIN por API). BR-01/BR-29: una cuenta por (email, role).
   */
  async register(dto: RegisterDto): Promise<RegisterResponse> {
    if (dto.role !== PublicRegisterRole.TENANT && dto.role !== PublicRegisterRole.LANDLORD) {
      this.raise(
        HttpStatus.BAD_REQUEST,
        'VALIDATION_ERROR',
        'Solicitud inválida',
        'Solo se puede registrar con rol TENANT o LANDLORD.',
      );
    }

    // BR-27: >= 18 años.
    const birth = new Date(`${dto.birthDate}T00:00:00Z`);
    if (Number.isNaN(birth.getTime())) {
      this.raise(
        HttpStatus.BAD_REQUEST,
        'VALIDATION_ERROR',
        'Solicitud inválida',
        'Fecha de nacimiento inválida.',
      );
    }
    const today = new Date();
    let age = today.getUTCFullYear() - birth.getUTCFullYear();
    const monthDiff = today.getUTCMonth() - birth.getUTCMonth();
    if (monthDiff < 0 || (monthDiff === 0 && today.getUTCDate() < birth.getUTCDate())) {
      age -= 1;
    }
    if (age < MIN_AGE) {
      this.raise(
        HttpStatus.BAD_REQUEST,
        'BR_27_UNDERAGE_USER',
        'Menor de edad',
        'Debes ser mayor de 18 años para registrarte.',
      );
    }

    // BR-29: unicidad (email, role) entre cuentas no anonimizadas.
    const existing = await this.prisma.user.findFirst({
      where: {
        email: { equals: dto.email, mode: 'insensitive' },
        role: dto.role,
        anonymizedAt: null,
      },
    });
    if (existing) {
      this.raise(
        HttpStatus.CONFLICT,
        'BR_29_DUPLICATE_ROLE_ACCOUNT',
        'Cuenta duplicada',
        'Ya existe una cuenta con este email y rol.',
      );
    }

    const passwordHash = await bcrypt.hash(dto.password, BCRYPT_ROUNDS);
    try {
      const user = await this.prisma.user.create({
        data: {
          email: dto.email,
          fullName: dto.fullName,
          birthDate: new Date(`${dto.birthDate}T00:00:00Z`),
          role: dto.role,
          passwordHash,
          privacyPolicyVersion: dto.privacyPolicyVersion,
          acceptedAt: new Date(),
        },
      });
      return {
        id: user.id.toString(),
        email: user.email,
        role: user.role as PublicRegisterRole,
      };
    } catch (error) {
      // Carrera sobre uq_users_email_role_active: mismo 409.
      const code = (error as { code?: string }).code;
      if (code === 'P2002' || code === '23505') {
        this.raise(
          HttpStatus.CONFLICT,
          'BR_29_DUPLICATE_ROLE_ACCOUNT',
          'Cuenta duplicada',
          'Ya existe una cuenta con este email y rol.',
        );
      }
      throw error;
    }
  }

  /**
   * POST /auth/login. Cuentas independientes por rol (BR-01): el error es
   * IDÉNTICO para email inexistente y contraseña incorrecta, y la comparación
   * bcrypt se hace siempre (contra DUMMY_HASH si no hay cuenta) para no
   * delatar por timing. SUSPENDED/BLOCKED: 403 solo DESPUÉS de validar la
   * contraseña (contraseña mala => 401, nunca 403).
   */
  async login(dto: LoginDto): Promise<AuthTokens> {
    const user = await this.prisma.user.findFirst({
      where: {
        email: { equals: dto.email, mode: 'insensitive' },
        role: dto.role,
        anonymizedAt: null,
      },
    });

    const storedHash = user?.passwordHash ?? DUMMY_HASH;
    const passwordOk = await bcrypt.compare(dto.password, storedHash);

    if (!user || !user.passwordHash || !passwordOk) {
      this.raise(
        HttpStatus.UNAUTHORIZED,
        'AUTH_INVALID_CREDENTIALS',
        'No autenticado',
        'Email o contraseña incorrectos.',
      );
    }
    if (user.status === 'SUSPENDED' || user.status === 'BLOCKED') {
      this.raise(
        HttpStatus.FORBIDDEN,
        'BR_21_ACCOUNT_SUSPENDED',
        'Cuenta suspendida',
        'La cuenta no está activa y no puede iniciar sesión.',
      );
    }

    return this.tokens.issuePair({
      id: user.id.toString(),
      role: user.role,
      tokenVersion: user.tokenVersion,
    });
  }

  /** POST /auth/refresh: rota el refresh token (revoca el anterior). */
  async refresh(dto: RefreshDto): Promise<AuthTokens> {
    return this.tokens.rotate(dto.refreshToken);
  }

  /**
   * POST /auth/logout: revoca el refresh token presentado. Idempotente y sin
   * revelar si el token existía: responde igual en todos los casos.
   */
  async logout(dto: LogoutDto, userId: string): Promise<void> {
    await this.tokens.revoke(dto.refreshToken, userId);
  }
}
