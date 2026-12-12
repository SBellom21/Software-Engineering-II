import { z } from 'zod';

export const SwipeFeedQuerySchema = z.object({
  cursor: z.string().regex(/^[1-9]\d{0,17}$/, 'Cursor inválido').optional(),
  limit: z.coerce.number().int().min(1).max(20).default(20),
});

export const SwipeSchema = z.object({
  direction: z.enum(['LEFT', 'RIGHT']),
  rulesConfirmed: z.boolean().optional().default(false),
});

export const LikeDecisionSchema = z.object({
  decision: z.enum(['ACCEPT', 'REJECT']),
});

export type SwipeFeedQueryDto = z.infer<typeof SwipeFeedQuerySchema>;
export type SwipeDto = z.infer<typeof SwipeSchema>;
export type LikeDecisionDto = z.infer<typeof LikeDecisionSchema>;
