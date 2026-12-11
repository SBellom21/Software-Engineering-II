import { z } from 'zod';
import { UserRole, UserStatus } from './enums';

/**
 * GET /users/me: perfil del usuario autenticado. Sin datos sensibles
 * (nada de passwordHash, tokenVersion ni mfaSecretEnc) y con el id como string.
 */
export const MeResponseSchema = z.object({
  id: z.string(),
  email: z.string(),
  fullName: z.string(),
  role: z.nativeEnum(UserRole),
  status: z.nativeEnum(UserStatus),
  verified: z.boolean(),
  /** BR-19: null = el inquilino todavía no responde el cuestionario. */
  profileScore: z.number().int().min(0).max(100).nullable(),
});
export type MeResponse = z.infer<typeof MeResponseSchema>;
