/**
 * Contrato del chat (R2) según el plan: Socket.IO en /ws/chat con chat:join y chat:send,
 * idempotencia por clientMsgId e historial REST con showDisclaimer (BR-15).
 *
 * TODO(R2): Santiago publicará estos tipos en packages/api-types y Tomás hará el gateway.
 * Si cambian los nombres o la forma, solo hay que ajustar este archivo.
 */

export const CHAT_NAMESPACE = '/ws/chat';

export const ChatEvent = {
  /** Cliente → servidor: entrar a la sala de una solicitud oficial. */
  JOIN: 'chat:join',
  /** Cliente → servidor: enviar un mensaje. */
  SEND: 'chat:send',
  /** Servidor → cliente: llegó un mensaje nuevo (propio o de la otra persona). */
  MESSAGE: 'chat:message',
} as const;

export const MESSAGE_MAX_LENGTH = 2000;

export interface ChatMessage {
  id: string;
  /** Id que genera el celular; el servidor no duplica mensajes con el mismo clientMsgId. */
  clientMsgId: string | null;
  senderId: string;
  body: string;
  createdAt: string;
}

/** GET /official-requests/:id/messages */
export interface ChatHistory {
  /** BR-15: true salvo que el arrendatario y el inmueble estén verificados. */
  showDisclaimer: boolean;
  messages: ChatMessage[];
  /** Datos opcionales para el encabezado y la tarjeta de la solicitud. */
  counterpart?: { fullName: string };
  property?: { type: 'APARTMENT' | 'HOUSE'; neighborhood: string };
  request?: { createdAt: string; rulesConfirmed: boolean; tenantScore?: number | null };
}

export interface JoinPayload {
  requestId: string;
}

export interface SendPayload {
  requestId: string;
  clientMsgId: string;
  body: string;
}

/** Respuesta (ack) de chat:join y chat:send. */
export type ChatAck<T = undefined> =
  | ({ ok: true } & (T extends undefined ? object : { message: T }))
  | { ok: false; code: string; detail?: string };
