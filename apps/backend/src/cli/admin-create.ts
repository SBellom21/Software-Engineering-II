/**
 * CLI admin:create (R1). No existe endpoint público para crear administradores.
 * Uso:
 *   pnpm --filter @arriendos/backend admin:create --email admin@arriendosbogota.co --name "Admin Principal"
 */
import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { createCipheriv, randomBytes } from 'crypto';
import { generateSecret, generateURI } from 'otplib';
import { parseArgs } from 'util';
import { z } from 'zod';
import { BCRYPT_ROUNDS } from '../modules/auth/auth.service';

const Input = z.object({
  email: z.string().email().toLowerCase(),
  name: z.string().trim().min(2).max(150),
  password: z.string().min(14).max(72).optional(),
});

function masterKey(): Buffer {
  const raw = (process.env.ADMIN_ENCRYPTION_MASTER_KEY ?? '').trim();
  const key = /^[0-9a-fA-F]{64}$/.test(raw) ? Buffer.from(raw, 'hex') : Buffer.from(raw, 'base64');
  if (key.length !== 32) throw new Error('ADMIN_ENCRYPTION_MASTER_KEY debe representar 32 bytes');
  return key;
}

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
    const existing = await prisma.user.findFirst({
      where: { email: { equals: input.email, mode: 'insensitive' }, anonymizedAt: null },
    });
    if (existing) throw new Error(`El correo ${input.email} ya tiene una cuenta ${existing.role}.`);

    const generatedPassword = input.password ? null : randomBytes(24).toString('base64url');
    const totpSecret = generateSecret();
    const admin = await prisma.user.create({
      data: {
        email: input.email,
        fullName: input.name,
        role: 'ADMIN',
        passwordHash: await bcrypt.hash(input.password ?? generatedPassword!, BCRYPT_ROUNDS),
        mfaSecretEnc: encrypt(totpSecret, key),
      },
    });

    console.log(`\nCuenta ADMIN creada (id ${admin.id}) para ${input.email}`);
    if (generatedPassword) {
      console.log(`Contraseña generada (una sola vez): ${generatedPassword}`);
    }
    console.log('Escanea esta URL en Google Authenticator / Authy (una sola vez):');
    console.log(
      generateURI({
        issuer: 'ArriendosBogota',
        label: input.email,
        secret: totpSecret,
      }),
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: Error) => {
  console.error(`admin:create falló: ${error.message}`);
  process.exit(1);
});
