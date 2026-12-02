import { z } from 'zod';

/** Params de ruta: ids BigInt siempre como string numérico (nunca Number). */
export const IdParamSchema = z.string().regex(/^\d+$/, 'El id debe ser un número.');
export type IdParam = z.infer<typeof IdParamSchema>;

/** POST /properties/:id/swipe */
export const SwipeSchema = z.object({
  direction: z.enum(['LEFT', 'RIGHT']),
  rulesConfirmed: z.boolean().optional().default(false),
});
export type SwipeDto = z.infer<typeof SwipeSchema>;

/** POST /landlord/likes/:likeId/decision */
export const DecisionSchema = z.object({
  decision: z.enum(['ACCEPT', 'REJECT']),
});
export type DecisionDto = z.infer<typeof DecisionSchema>;
