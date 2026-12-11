import { z } from 'zod';
import { PublicRegisterRole } from './enums';

/** BR-02: El rol se elige ANTES de pedir credenciales. BR-27: >= 18 años. */
export const RegisterSchema = z.object({
  role: z.nativeEnum(PublicRegisterRole),
  fullName: z.string().min(2).max(120),
  email: z.string().email().toLowerCase(),
  birthDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Formato YYYY-MM-DD requerido'),
  password: z.string().min(8).max(72),
  privacyPolicyVersion: z.string().min(1),
});

/** BR-01: cuentas independientes por rol; el rol viaja en el login. */
export const LoginSchema = z.object({
  email: z.string().email().toLowerCase(),
  password: z.string().min(1).max(72),
  role: z.nativeEnum(PublicRegisterRole),
});

export const RefreshSchema = z.object({
  refreshToken: z.string().min(10).max(512),
});

/** Logout: el cliente manda el refresh que todavía tiene; la respuesta es 204 igual para todos. */
export const LogoutSchema = z.object({
  refreshToken: z.string().min(10).max(512),
});

export const SelectRoleSchema = z.object({
  selectionToken: z.string().min(10),
  role: z.nativeEnum(PublicRegisterRole),
});

/** 201 de POST /auth/register: sin tokens (el login los emite). */
export const RegisterResponseSchema = z.object({
  id: z.string(),
  email: z.string(),
  role: z.nativeEnum(PublicRegisterRole),
});
export type RegisterResponse = z.infer<typeof RegisterResponseSchema>;

/** Par de tokens: access corto + refresh (rotado en cada uso). */
export const AuthTokensSchema = z.object({
  accessToken: z.string(),
  refreshToken: z.string(),
  tokenType: z.literal('Bearer'),
  expiresIn: z.number().int(),
});
export type AuthTokens = z.infer<typeof AuthTokensSchema>;

export type RegisterDto = z.infer<typeof RegisterSchema>;
export type LoginDto = z.infer<typeof LoginSchema>;
export type RefreshDto = z.infer<typeof RefreshSchema>;
export type LogoutDto = z.infer<typeof LogoutSchema>;
export type SelectRoleDto = z.infer<typeof SelectRoleSchema>;
