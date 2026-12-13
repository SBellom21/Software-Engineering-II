import { z } from 'zod';

const NumericIdSchema = z
  .union([
    z.string().regex(/^[1-9]\d{0,17}$/, 'Debe ser un id numérico positivo'),
    z.number().int().positive(),
  ])
  .transform((val) => String(val));

export const CreateOfficialRequestSchema = z.object({
  propertyId: NumericIdSchema,
  rulesConfirmed: z.boolean({ required_error: 'rulesConfirmed es obligatorio' }),
});

export const OfficialRequestsInboxQuerySchema = z.object({
  propertyId: NumericIdSchema.optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});

export const SendMessageSchema = z.object({
  body: z.string().trim().min(1, 'El mensaje no puede estar vacío').max(2000),
  clientMsgId: z.string().uuid('clientMsgId debe ser UUID válido').optional(),
});

export const MessagesQuerySchema = z.object({
  cursor: NumericIdSchema.optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

export const RegisterPushTokenSchema = z.object({
  expoPushToken: z.string().min(10).max(255),
  platform: z.enum(['ios', 'android']),
});

export type CreateOfficialRequestDto = z.infer<typeof CreateOfficialRequestSchema>;
export type OfficialRequestsInboxQueryDto = z.infer<typeof OfficialRequestsInboxQuerySchema>;
export type SendMessageDto = z.infer<typeof SendMessageSchema>;
export type MessagesQueryDto = z.infer<typeof MessagesQuerySchema>;
export type RegisterPushTokenDto = z.infer<typeof RegisterPushTokenSchema>;