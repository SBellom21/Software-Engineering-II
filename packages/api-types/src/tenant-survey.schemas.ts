import { z } from 'zod';

/**
 * Cuestionario del inquilino (BR-19 / calculateTenantScore, escala 100 pts).
 * Espejo local de los enums de apps/backend/src/modules/scoring/domain/tenant.score.ts:
 * api-types no importa el backend (regla de AGENTS.md).
 */
export const IncomeStabilitySchema = z.enum([
  'INDEFINITE_CONTRACT',
  'PENSION',
  'FIXED_TERM_1Y_PLUS',
  'SELF_EMPLOYED_WITH_HISTORY',
  'OTHER',
]);
export type IncomeStabilityAnswer = z.infer<typeof IncomeStabilitySchema>;

export const GuarantorBackingSchema = z.enum(['PROPERTY_OR_POLICY', 'INCOME', 'NONE']);
export type GuarantorBackingAnswer = z.infer<typeof GuarantorBackingSchema>;

export const RentalHistorySchema = z.enum([
  'FIRST_TIME',
  'ONE_VERIFIED',
  'TWO_OR_MORE_VERIFIED',
]);
export type RentalHistoryAnswer = z.infer<typeof RentalHistorySchema>;

/** POST /tenant/survey — números finitos; NaN/Infinity e inválidos → 400 por Zod. */
export const TenantSurveySchema = z.object({
  monthlyIncome: z.number().positive().finite(),
  targetRent: z.number().positive().finite(),
  incomeStability: IncomeStabilitySchema,
  employmentMonths: z.number().int().min(0).finite(),
  guarantor: GuarantorBackingSchema,
  rentalHistory: RentalHistorySchema,
});
export type TenantSurveyDto = z.infer<typeof TenantSurveySchema>;

/** Respuesta del endpoint: entero de 0 a 100. */
export const TenantSurveyResponseSchema = z.object({
  score: z.number().int().min(0).max(100),
});
export type TenantSurveyResponse = z.infer<typeof TenantSurveyResponseSchema>;
