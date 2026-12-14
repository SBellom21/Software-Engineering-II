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

/** Formato único al ESCRIBIR reglas booleanas PETS/SMOKERS. */
export const BooleanRuleValueSchema = z.enum(['ALLOWED', 'NOT_ALLOWED']);
export type BooleanRuleValue = z.infer<typeof BooleanRuleValueSchema>;

/** Límites de las reglas numéricas (entero en texto, VARCHAR(100) en la DB). */
export const MAX_OCCUPANTS_MIN = 1;
export const MAX_OCCUPANTS_MAX = 20;
export const MIN_CONTRACT_DURATION_MIN = 1;
export const MIN_CONTRACT_DURATION_MAX = 60;

function isIntegerInRange(value: string, min: number, max: number): boolean {
  if (!/^\d+$/.test(value)) {
    return false;
  }
  const n = Number(value);
  return Number.isSafeInteger(n) && n >= min && n <= max;
}

/**
 * Validación al escribir (create/update): PETS/SMOKERS solo ALLOWED/NOT_ALLOWED,
 * MAX_OCCUPANTS 1–20 y MIN_CONTRACT_DURATION 1–60 como entero en texto.
 * La lectura (PropertyRuleSchema) sigue siendo string libre para tolerar
 * filas legadas con 'SI'/'NO'.
 */
export const PropertyRuleInputSchema = z
  .object({
    ruleType: PropertyRuleTypeSchema,
    /** VARCHAR(100) en la DB. */
    value: z.string().min(1).max(100),
  })
  .superRefine((rule, ctx) => {
    if (rule.ruleType === 'PETS' || rule.ruleType === 'SMOKERS') {
      if (rule.value !== 'ALLOWED' && rule.value !== 'NOT_ALLOWED') {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['value'],
          message: 'El valor debe ser ALLOWED o NOT_ALLOWED.',
        });
      }
      return;
    }
    if (rule.ruleType === 'MAX_OCCUPANTS') {
      if (!isIntegerInRange(rule.value, MAX_OCCUPANTS_MIN, MAX_OCCUPANTS_MAX)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['value'],
          message: `Debe ser un entero entre ${MAX_OCCUPANTS_MIN} y ${MAX_OCCUPANTS_MAX}.`,
        });
      }
      return;
    }
    if (!isIntegerInRange(rule.value, MIN_CONTRACT_DURATION_MIN, MIN_CONTRACT_DURATION_MAX)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['value'],
        message: `Debe ser un entero entre ${MIN_CONTRACT_DURATION_MIN} y ${MIN_CONTRACT_DURATION_MAX}.`,
      });
    }
  });
export type PropertyRuleInput = z.infer<typeof PropertyRuleInputSchema>;

/** Fotos al publicar: entre 3 y 6 (la edición no toca las fotos). */
export const PHOTOS_MIN = 3;
export const PHOTOS_MAX = 6;

/**
 * Solo URL https + posición; no hay subida a S3 en el prototipo.
 * La lectura (PropertyPhotoSchema) no valida el formato.
 */
export const PropertyPhotoInputSchema = z.object({
  storageRef: z
    .string()
    .min(1)
    .max(500)
    .regex(/^https:\/\//, 'La URL debe empezar con https://'),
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
  photos: z.array(PropertyPhotoInputSchema).min(PHOTOS_MIN).max(PHOTOS_MAX),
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
  /**
   * Cuestionario PROPERTY del inmueble (SurveyResponse.answers), para
   * precargar el wizard de edición. Nullable: una fila sin SurveyResponse
   * (o con respuestas incompletas) lo devuelve como null.
   */
  questionnaire: PropertyQuestionnaireSchema.nullable(),
});
export type LandlordProperty = z.infer<typeof LandlordPropertySchema>;
