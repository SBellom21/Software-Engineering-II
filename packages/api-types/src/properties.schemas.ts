import { z } from 'zod';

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
