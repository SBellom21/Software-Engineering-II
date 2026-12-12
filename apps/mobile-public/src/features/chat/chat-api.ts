import { DomainErrorCode } from '@arriendos/api-types';
import { ApiProblemError, apiRequest } from '../../services/api-client';
import { ChatHistory } from './chat-contract';

export function fetchChatHistory(requestId: string): Promise<ChatHistory> {
  return apiRequest<ChatHistory>(`/official-requests/${encodeURIComponent(requestId)}/messages`);
}

/** Id del usuario actual, para saber qué mensajes son propios. Si el token venció, lo renueva. */
export async function fetchMyUserId(): Promise<string> {
  const me = await apiRequest<{ id: string }>('/users/me');
  return String(me.id);
}

export function isSessionExpired(error: unknown): boolean {
  return error instanceof ApiProblemError && error.problem.status === 401;
}

const MESSAGES: Record<string, string> = {
  [DomainErrorCode.AUTH_UNAUTHENTICATED]: 'Tu sesión venció. Inicia sesión de nuevo.',
  [DomainErrorCode.AUTH_FORBIDDEN_ROLE]: 'No tienes acceso a esta conversación.',
  [DomainErrorCode.RESOURCE_NOT_FOUND]: 'Esta conversación no existe.',
  [DomainErrorCode.BR_21_ACCOUNT_SUSPENDED]: 'Tu cuenta está suspendida o bloqueada.',
  CHAT_FORBIDDEN: 'No tienes acceso a esta conversación.',
  CHAT_REQUEST_NOT_ACTIVE: 'Esta solicitud ya no está activa. Puedes leer los mensajes.',
};

export function getChatErrorMessage(error: unknown): string {
  if (error instanceof ApiProblemError) {
    return MESSAGES[error.problem.code] ?? 'No pudimos cargar la conversación.';
  }
  return 'No pudimos conectarnos. Revisa tu internet e inténtalo de nuevo.';
}

export function getChatCodeMessage(code: string): string {
  return MESSAGES[code] ?? 'No pudimos entrar a la conversación.';
}
