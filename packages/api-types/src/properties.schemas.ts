import { z } from 'zod';
import { PropertyType } from './enums';

/** Reglas de la propiedad (RuleType del schema, espejo local para no acoplar enums). */
export const PropertyRuleTypeSchema = z.enum([
  'PETS',
  'SMOKERS',
  'MAX_OCCUPANTS',
  'MIN_CONTRACT_DURATION',
]);
export type PropertyRuleType = z.infer<typeof PropertyRuleTypeSchema>;

/** GET /properties/swipe-feed — cursor sobre el id (string numérico, nunca Number). */
export const SwipeFeedQuerySchema = z.object({
  cursor: z.string().regex(/^\d+$/, 'El cursor debe ser un número.').optional(),
});
export type SwipeFeedQuery = z.infer<typeof SwipeFeedQuerySchema>;

/** Lo mínimo para pintar la tarjeta del swipe. Nunca incluye datos de likes. */
export const SwipeFeedItemSchema = z.object({
  id: z.string(),
  neighborhood: z.string(),
  city: z.string(),
  /** Decimal serializado explícitamente como string (nunca Number). */
  price: z.string(),
  bedrooms: z.number().int(),
  bathrooms: z.number().int(),
  amenities: z.array(z.string()),
  photos: z.array(
    z.object({
      storageRef: z.string(),
      position: z.number().int(),
    }),
  ),
  rules: z.array(
    z.object({
      ruleType: PropertyRuleTypeSchema,
      value: z.string(),
    }),
  ),
  priceQualityScore: z.number().int().nullable(),
  verified: z.boolean(),
});
export type SwipeFeedItem = z.infer<typeof SwipeFeedItemSchema>;

export const SwipeFeedResponseSchema = z.object({
  items: z.array(SwipeFeedItemSchema),
  nextCursor: z.string().nullable(),
});
export type SwipeFeedResponse = z.infer<typeof SwipeFeedResponseSchema>;

/** Espejo de scoring/domain: condition / lighting / security del cuestionario PROPERTY. */
export const PropertyConditionSchema = z.enum(['NEW_OR_REMODELED', 'GOOD', 'REGULAR']);
export const PropertyLightingSchema = z.enum(['EXCELLENT', 'GOOD', 'BASIC']);
export const PropertySecuritySchema = z.enum(['FULL', 'PARTIAL', 'BASIC']);

/** Cuestionario v1 del inmueble (RFC-03 / calculatePropertyScore). */
export const PropertyQuestionnaireSchema = z.object({
  condition: PropertyConditionSchema,
  lighting: PropertyLightingSchema,
  security: PropertySecuritySchema,
  hasLivingRoom: z.boolean(),
  hasDiningRoom: z.boolean(),
  hasParking: z.boolean(),
});
export type PropertyQuestionnaire = z.infer<typeof PropertyQuestionnaireSchema>;

export const PropertyRuleInputSchema = z.object({
  ruleType: PropertyRuleTypeSchema,
  /** VARCHAR(100) en la DB. */
  value: z.string().min(1).max(100),
});
export type PropertyRuleInput = z.infer<typeof PropertyRuleInputSchema>;

/** Solo URL/storageRef + posición; no hay subida a S3 en el prototipo. */
export const PropertyPhotoInputSchema = z.object({
  storageRef: z.string().min(1).max(500),
  position: z.number().int().min(0),
});
export type PropertyPhotoInput = z.infer<typeof PropertyPhotoInputSchema>;

/** POST /landlord/properties */
export const CreatePropertySchema = z.object({
  type: z.nativeEnum(PropertyType),
  address: z.string().min(1).max(255),
  neighborhood: z.string().min(1).max(100),
  /** Decimal(12,2) > 0 (chk_properties_price_positive). */
  price: z.number().positive().max(9_999_999_999.99),
  bedrooms: z.number().int().min(0).max(32767),
  bathrooms: z.number().int().min(0).max(32767),
  title: z.string().min(1).max(255).optional(),
  areaM2: z.number().positive().max(1_000_000).optional(),
  floor: z.number().int().min(-200).max(500).optional(),
  amenities: z.array(z.string().min(1).max(100)).max(50).optional(),
  rules: z.array(PropertyRuleInputSchema).max(20),
  photos: z.array(PropertyPhotoInputSchema).max(30).optional(),
  questionnaire: PropertyQuestionnaireSchema,
});
export type CreatePropertyDto = z.infer<typeof CreatePropertySchema>;

/** PATCH /landlord/properties/:id — campos opcionales; las fotos no se editan (fuera de alcance). */
export const UpdatePropertySchema = CreatePropertySchema.partial().omit({ photos: true });
export type UpdatePropertyDto = z.infer<typeof UpdatePropertySchema>;

export const PropertyRuleSchema = z.object({
  ruleType: PropertyRuleTypeSchema,
  value: z.string(),
});
export type PropertyRule = z.infer<typeof PropertyRuleSchema>;

export const PropertyPhotoSchema = z.object({
  storageRef: z.string(),
  position: z.number().int(),
});
export type PropertyPhoto = z.infer<typeof PropertyPhotoSchema>;

/**
 * GET /landlord/properties — propiedad propia del arrendador.
 * ids como string; price serializado explícitamente como string (Decimal).
 */
export const LandlordPropertySchema = z.object({
  id: z.string(),
  title: z.string().nullable(),
  type: z.nativeEnum(PropertyType),
  address: z.string(),
  city: z.string(),
  neighborhood: z.string(),
  price: z.string(),
  bedrooms: z.number().int(),
  bathrooms: z.number().int(),
  areaM2: z.number().nullable(),
  floor: z.number().int().nullable(),
  amenities: z.array(z.string()),
  status: z.enum(['AVAILABLE', 'OCCUPIED', 'DEACTIVATED']),
  priceQualityScore: z.number().int().nullable(),
  verified: z.boolean(),
  photos: z.array(PropertyPhotoSchema),
  rules: z.array(PropertyRuleSchema),
});
export type LandlordProperty = z.infer<typeof LandlordPropertySchema>;
