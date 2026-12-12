import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  AdminLoginDto,
  AdminLoginSchema,
  AdminMfaVerifyDto,
  AdminMfaVerifySchema,
  DomainErrorCode,
} from '@arriendos/api-types';
import * as bcrypt from 'bcrypt';
import { createDecipheriv } from 'crypto';
import { verifySync } from 'otplib';
import { DomainException } from '../../common/Exceptions/domain.exception';
import { ZodValidationPipe } from '../../common/Pipes/zod-validation.pipe';
import { PrismaService } from '../../common/prisma/prisma.service';
import { secret, toPublicView } from './auth.service';

const ADMIN_ACCESS_TTL_SECONDS = 300; // 5 minutos en RAM

function decryptTotpSecret(encrypted: string): string {
  const rawKey = (process.env.ADMIN_ENCRYPTION_MASTER_KEY ?? '').trim();
  const key = /^[0-9a-fA-F]{64}$/.test(rawKey)
    ? Buffer.from(rawKey, 'hex')
    : Buffer.from(rawKey, 'base64');
  if (key.length !== 32) {
    throw new DomainException(
      DomainErrorCode.INTERNAL_ERROR,
      'ADMIN_ENCRYPTION_MASTER_KEY inválida.',
      HttpStatus.INTERNAL_SERVER_ERROR,
      'Configuración inválida',
    );
  }

  const [version, ivB64, tagB64, dataB64] = encrypted.split(':');
  if (version !== 'v1' || !ivB64 || !tagB64 || !dataB64) {
    throw new Error('Formato de secreto MFA inválido');
  }

  const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(ivB64, 'base64'));
  decipher.setAuthTag(Buffer.from(tagB64, 'base64'));
  return Buffer.concat([
    decipher.update(Buffer.from(dataB64, 'base64')),
    decipher.final(),
  ]).toString('utf8');
}

@ApiTags('Admin Auth')
@Controller('admin/auth')
export class AdminAuthController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
  ) {}

  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Paso 1 Login Admin: valida credenciales y emite mfaSessionToken (120s)' })
  async login(@Body(new ZodValidationPipe(AdminLoginSchema)) dto: AdminLoginDto) {
    const admin = await this.prisma.user.findFirst({
      where: {
        email: { equals: dto.email, mode: 'insensitive' },
        role: 'ADMIN',
        anonymizedAt: null,
      },
    });

    if (
      !admin ||
      !admin.passwordHash ||
      !admin.mfaSecretEnc ||
      !(await bcrypt.compare(dto.password, admin.passwordHash))
    ) {
      throw new DomainException(
        DomainErrorCode.AUTH_INVALID_CREDENTIALS,
        'Credenciales administrativas inválidas.',
        HttpStatus.UNAUTHORIZED,
        'Credenciales inválidas',
      );
    }

    if (admin.status !== 'ACTIVE') {
      throw new DomainException(
        DomainErrorCode.BR_21_ACCOUNT_SUSPENDED,
        'Cuenta administrativa suspendida o bloqueada.',
        HttpStatus.FORBIDDEN,
        'Cuenta suspendida',
      );
    }

    const mfaSessionToken = await this.jwt.signAsync(
      { sub: admin.id.toString(), tv: admin.tokenVersion, typ: 'admin_mfa' },
      { secret: secret('JWT_SELECTION_SECRET'), expiresIn: 120 },
    );

    return { mfaRequired: true, mfaSessionToken, expiresIn: 120 };
  }

  @Post('mfa-verify')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Paso 2 Login Admin: verifica TOTP 6 dígitos y emite JWT de 5 min' })
  async verifyMfa(@Body(new ZodValidationPipe(AdminMfaVerifySchema)) dto: AdminMfaVerifyDto) {
    const payload = await this.jwt
      .verifyAsync(dto.mfaSessionToken, { secret: secret('JWT_SELECTION_SECRET') })
      .catch(() => null);

    if (!payload || payload.typ !== 'admin_mfa') {
      throw new DomainException(
        DomainErrorCode.AUTH_MFA_REQUIRED,
        'El token de sesión MFA expiró o es inválido.',
        HttpStatus.UNAUTHORIZED,
        'MFA inválido',
      );
    }

    const admin = await this.prisma.user.findUnique({ where: { id: BigInt(payload.sub) } });
    if (
      !admin ||
      admin.role !== 'ADMIN' ||
      admin.status !== 'ACTIVE' ||
      !admin.mfaSecretEnc ||
      admin.tokenVersion !== payload.tv
    ) {
      throw new DomainException(
        DomainErrorCode.AUTH_UNAUTHENTICATED,
        'Cuenta administrativa no válida.',
        HttpStatus.UNAUTHORIZED,
        'No autenticado',
      );
    }

    const totpSecret = decryptTotpSecret(admin.mfaSecretEnc);
    const check = verifySync({ token: dto.totpCode, secret: totpSecret });
    if (!check.valid) {
      throw new DomainException(
        DomainErrorCode.AUTH_INVALID_CREDENTIALS,
        'Código TOTP incorrecto.',
        HttpStatus.UNAUTHORIZED,
        'Código inválido',
      );
    }

    const accessToken = await this.jwt.signAsync(
      {
        sub: admin.id.toString(),
        role: 'ADMIN',
        tv: admin.tokenVersion,
        typ: 'admin_access',
        mfaVerified: true,
      },
      { expiresIn: ADMIN_ACCESS_TTL_SECONDS },
    );

    return {
      user: toPublicView(admin),
      accessToken,
      tokenType: 'Bearer' as const,
      expiresIn: ADMIN_ACCESS_TTL_SECONDS,
    };
  }
}
