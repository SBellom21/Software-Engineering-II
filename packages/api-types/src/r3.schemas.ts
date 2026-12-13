import { z } from 'zod';
import { VerificationTarget } from './enums';

const NumericIdSchema = z
  .union([
    z.string().regex(/^[1-9]\d{0,17}$/, 'Debe ser un id numérico positivo'),
    z.number().int().positive(),
  ])
  .transform((val) => String(val));

export const CreateVerificationRequestSchema = z.discriminatedUnion('target', [
  z.object({ target: z.literal(VerificationTarget.USER) }).strict(),
  z.object({ target: z.literal(VerificationTarget.PROPERTY), propertyId: NumericIdSchema }).strict(),
]);

export const AdminLoginSchema = z.object({
  email: z.string().email().toLowerCase(),
  password: z.string().min(1).max(72),
});

export const AdminMfaVerifySchema = z.object({
  mfaSessionToken: z.string().min(10),
  totpCode: z.string().regex(/^\d{6}$/, 'El código TOTP debe tener 6 dígitos'),
});

export const ReviewVerificationSchema = z
  .object({
    decision: z.enum(['APPROVED', 'REJECTED']),
    rejectionReason: z.string().trim().min(5).max(500).optional(),
  })
  .refine((d) => d.decision !== 'REJECTED' || Boolean(d.rejectionReason), {
    message: 'rejectionReason es obligatorio al rechazar',
    path: ['rejectionReason'],
  });

export const DataDeletionRequestSchema = z.object({
  reason: z.string().trim().max(500).optional(),
});

export type CreateVerificationRequestDto = z.infer<typeof CreateVerificationRequestSchema>;
export type AdminLoginDto = z.infer<typeof AdminLoginSchema>;
export type AdminMfaVerifyDto = z.infer<typeof AdminMfaVerifySchema>;
export type ReviewVerificationDto = z.infer<typeof ReviewVerificationSchema>;
export type DataDeletionRequestDto = z.infer<typeof DataDeletionRequestSchema>;
