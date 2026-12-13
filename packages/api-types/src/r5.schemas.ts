import { z } from 'zod';

const NumericIdSchema = z
  .union([
    z.string().regex(/^[1-9]\d{0,17}$/, 'Debe ser un id numérico positivo'),
    z.number().int().positive(),
  ])
  .transform((val) => String(val));

const IsoDateStringSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Formato YYYY-MM-DD requerido');

export const CreateLeaseSchema = z.object({
  officialRequestId: NumericIdSchema,
  startDate: IsoDateStringSchema,
  endDate: IsoDateStringSchema.optional(),
});

export const EndLeaseSchema = z
  .object({
    endDate: IsoDateStringSchema.optional(),
  })
  .optional()
  .transform((val) => val ?? {});

export const CreateRatingSchema = z.object({
  stars: z.number().int().min(1).max(5),
  comment: z
    .string()
    .trim()
    .max(1000)
    .nullish()
    .transform((val) => val || null),
});

export const CreateReportSchema = z.object({
  reportedId: NumericIdSchema,
  reason: z.string().trim().min(5, 'Describe el motivo (mínimo 5 caracteres)').max(1000),
});

export const ModerateUserSchema = z.object({
  status: z.enum(['ACTIVE', 'SUSPENDED', 'BLOCKED']),
  reason: z.string().trim().min(5, 'El motivo es obligatorio').max(500),
});

export const UpdateRankingWeightsSchema = z.object({
  scoreWeight: z.number().min(0).max(100),
  verifiedBonus: z.number().min(0).max(100),
  starsWeight: z.number().min(0).max(100),
});

export const UpdateScoringModelSchema = z.object({
  weights: z.record(z.unknown()),
});

export const ReauthorizeGmailSchema = z
  .object({
    code: z.string().min(10).optional(),
    refreshToken: z.string().min(10).optional(),
    redirectUri: z.string().url().optional(),
  })
  .refine((d) => Boolean(d.code || d.refreshToken), {
    message: 'Envía code (OAuth) o refreshToken',
  });

export type CreateLeaseDto = z.infer<typeof CreateLeaseSchema>;
export type EndLeaseDto = z.infer<typeof EndLeaseSchema>;
export type CreateRatingDto = z.infer<typeof CreateRatingSchema>;
export type CreateReportDto = z.infer<typeof CreateReportSchema>;
export type ModerateUserDto = z.infer<typeof ModerateUserSchema>;
export type UpdateRankingWeightsDto = z.infer<typeof UpdateRankingWeightsSchema>;
export type UpdateScoringModelDto = z.infer<typeof UpdateScoringModelSchema>;
export type ReauthorizeGmailDto = z.infer<typeof ReauthorizeGmailSchema>;
