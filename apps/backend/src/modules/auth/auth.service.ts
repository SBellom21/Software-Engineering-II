import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import {
  PublicRegisterRole,
  RegisterDto,
  RegisterResponse,
} from '@arriendos/api-types';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../../common/prisma/prisma.service';

/** BR-27: factor 12 (PLAN_RELEASES). */
const BCRYPT_ROUNDS = 12;
const MIN_AGE = 18;

@Injectable()
export class AuthService {
  constructor(private readonly prisma: PrismaService) {}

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
}
