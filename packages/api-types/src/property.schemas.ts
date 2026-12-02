import { z } from 'zod';
import { PropertyType, RuleType } from './enums';
import { PropertySurveyAnswersSchema } from './survey.schemas';

export const PropertyRuleInputSchema = z.object({
  ruleType: z.nativeEnum(RuleType),
  value: z.string().min(1).max(100),
});

export const CreatePropertySchema = z.object({
  type: z.nativeEnum(PropertyType),
  address: z.string().min(5).max(255),
  neighborhood: z.string().min(2).max(100),
  zoneId: z.number().int().positive().optional(),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  price: z.number().positive(),
  bedrooms: z.number().int().min(0),
  bathrooms: z.number().int().min(0),
  amenities: z.array(z.string().min(1).max(60)).default([]),
  rules: z.array(PropertyRuleInputSchema).default([]),
  photoStorageRefs: z.array(z.string().min(1).max(500)).max(10).default([]),
  surveyAnswers: PropertySurveyAnswersSchema,
});

export const UpdatePropertySchema = CreatePropertySchema.omit({ type: true }).partial();

export const SearchPropertiesQuerySchema = z.object({
  zoneId: z.coerce.number().int().positive().optional(),
  minPrice: z.coerce.number().positive().optional(),
  maxPrice: z.coerce.number().positive().optional(),
  bedrooms: z.coerce.number().int().min(0).optional(),
  bathrooms: z.coerce.number().int().min(0).optional(),
  type: z.nativeEnum(PropertyType).optional(),
  amenities: z.array(z.string().min(1)).optional(),
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export type PropertyRuleInput = z.infer<typeof PropertyRuleInputSchema>;
export type CreatePropertyDto = z.infer<typeof CreatePropertySchema>;
export type UpdatePropertyDto = z.infer<typeof UpdatePropertySchema>;
export type SearchPropertiesQueryDto = z.infer<typeof SearchPropertiesQuerySchema>;
