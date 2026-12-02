import { z } from 'zod';

export const TenantSurveyAnswersSchema = z.object({
  incomeToRentRatio: z.enum([
    'GE_3X',
    'BETWEEN_2_AND_3X',
    'BETWEEN_1_5_AND_2X',
    'LT_1_5X',
  ]),
  employmentStability: z.enum([
    'INDEFINITE_OR_PENSION',
    'FIXED_TERM_GE_1Y',
    'INDEPENDENT_WITH_HISTORY',
    'OTHER',
  ]),
  employmentTenure: z.enum(['GE_2Y', 'BETWEEN_6M_AND_2Y', 'LT_6M']),
  guarantorSupport: z.enum([
    'REAL_ESTATE_OR_POLICY',
    'INCOME_GUARANTOR',
    'NONE',
  ]),
  rentalHistory: z.enum(['GE_2_REFS', 'ONE_REF', 'FIRST_RENTAL']),
});

export const PropertySurveyAnswersSchema = z.object({
  bedrooms: z.number().int().min(0),
  bathrooms: z.number().int().min(0),
  hasLivingRoom: z.boolean(),
  hasDiningRoom: z.boolean(),
  hasParking: z.boolean(),
  physicalCondition: z.enum([
    'NEW_OR_REMODELED_LT_5Y',
    'GOOD_5_TO_15Y',
    'REGULAR_GT_15Y',
  ]),
  lightingAndFinishes: z.enum(['EXCELLENT', 'GOOD', 'BASIC']),
  securityAndTransport: z.enum([
    'GUARD_24H_AND_TRANSIT',
    'PARTIAL_GUARD',
    'BASIC',
  ]),
});

export type TenantSurveyAnswers = z.infer<typeof TenantSurveyAnswersSchema>;
export type PropertySurveyAnswers = z.infer<typeof PropertySurveyAnswersSchema>;
