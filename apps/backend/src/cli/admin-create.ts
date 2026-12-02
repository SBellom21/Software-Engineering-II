/**
 * CLI admin:create (R1). No existe endpoint público para crear administradores.
 * Uso:
 *   pnpm --filter @arriendos/backend admin:create --email admin@arriendosbogota.co --name "Admin Principal"
 * Requiere DATABASE_URL y ADMIN_ENCRYPTION_MASTER_KEY (openssl rand -hex 32).
 * Contraseña opcional con ADMIN_INITIAL_PASSWORD (mín. 14); si no llega, se genera y se muestra una vez.
 */
import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { createCipheriv, randomBytes } from 'crypto';
import { authenticator } from 'otplib';
import { parseArgs } from 'util';
import { z } from 'zod';
import { BCRYPT_ROUNDS } from '../modules/auth/auth.service';

const Input = z.object({
  email: z.string().email().toLowerCase(),
  name: z.string().trim().min(2).max(150),
  password: z.string().min(14).max(72).optional(),
});

/** ADMIN_ENCRYPTION_MASTER_KEY: 64 caracteres hex o base64 de 32 bytes (AES-256). */
function masterKey(): Buffer {
  const raw = (process.env.ADMIN_ENCRYPTION_MASTER_KEY ?? '').trim();
  const key = /^[0-9a-fA-F]{64}$/.test(raw) ? Buffer.from(raw, 'hex') : Buffer.from(raw, 'base64');
  if (key.length !== 32) throw new Error('ADMIN_ENCRYPTION_MASTER_KEY debe representar 32 bytes');
  return key;
}

/** AES-256-GCM. Formato que lee el MFA de Tomás: v1:<iv>:<tag>:<cifrado> en base64. */
function encrypt(plain: string, key: Buffer): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const data = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return ['v1', iv.toString('base64'), tag.toString('base64'), data.toString('base64')].join(':');
}

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: { email: { type: 'string' }, name: { type: 'string' }, password: { type: 'string' } },
  });
  const parsed = Input.safeParse({
    ...values,
    password: values.password ?? process.env.ADMIN_INITIAL_PASSWORD,
  });
  if (!parsed.success) {
    throw new Error(parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '));
  }
  const input = parsed.data;
  const key = masterKey();
  const prisma = new PrismaClient();
  try {
    // Un correo de administración no puede tener cuentas TENANT/LANDLORD (ni otro ADMIN).
    const existing = await prisma.user.findFirst({
      where: { email: { equals: input.email, mode: 'insensitive' }, anonymizedAt: null },
    });
    if (existing) throw new Error(`El correo ${input.email} ya tiene una cuenta ${existing.role}.`);

    const generatedPassword = input.password ? null : randomBytes(24).toString('base64url');
    const totpSecret = authenticator.generateSecret(20); // 160 bits en base32 (RFC 4226)
    const admin = await prisma.user.create({
      data: {
        email: input.email,
        fullName: input.name,
        role: 'ADMIN',
        passwordHash: await bcrypt.hash(input.password ?? generatedPassword!, BCRYPT_ROUNDS),
        mfaSecretEnc: encrypt(totpSecret, key),
      },
    });

    console.log(`\n✔ Cuenta ADMIN creada (id ${admin.id}) para ${input.email}`);
    if (generatedPassword)
      console.log(`  Contraseña generada (se muestra UNA sola vez): ${generatedPassword}`);
    console.log('  Escanea esta URL en Google Authenticator / Authy (se muestra UNA sola vez):');
    console.log(`  ${authenticator.keyuri(input.email, 'ArriendosBogota', totpSecret)}\n`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: Error) => {
  console.error(`✖ admin:create falló: ${error.message}`);
  process.exit(1);
});
