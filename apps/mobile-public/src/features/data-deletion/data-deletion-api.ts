import { DomainErrorCode } from '@arriendos/api-types';
import { ApiProblemError, apiRequest } from '../../services/api-client';

/**
 * Contrato supuesto según el plan (R3, Tomás): POST /users/me/data-deletion y un proceso que
 * anonimiza los datos en máximo 48 h si no hay un arriendo ACTIVE (RNF-07, Ley 1581).
 * Columnas de la tabla data_deletion_requests: status, reason, requested_at, deadline_at.
 * TODO(R3): ajustar cuando Tomás haga el endpoint y Santiago publique el DTO en api-types.
 */
export interface DataDeletionRequest {
  id: string;
  status: string;
  requestedAt: string;
  deadlineAt: string;
}

export const REASON_MAX_LENGTH = 500;

export function requestDataDeletion(reason: string): Promise<DataDeletionRequest> {
  const trimmed = reason.trim().slice(0, REASON_MAX_LENGTH);
  return apiRequest<DataDeletionRequest>('/users/me/data-deletion', {
    method: 'POST',
    body: trimmed ? { reason: trimmed } : {},
  });
}

export function isSessionExpired(error: unknown): boolean {
  return error instanceof ApiProblemError && error.problem.status === 401;
}

const MESSAGES: Record<string, string> = {
  [DomainErrorCode.AUTH_UNAUTHENTICATED]: 'Tu sesión venció. Inicia sesión de nuevo.',
  [DomainErrorCode.BR_21_ACCOUNT_SUSPENDED]: 'Tu cuenta está suspendida o bloqueada.',
  [DomainErrorCode.VALIDATION_ERROR]: 'Revisa el motivo e inténtalo de nuevo.',
};

export function getDeletionErrorMessage(error: unknown): string {
  if (!(error instanceof ApiProblemError)) {
    return 'No pudimos conectarnos. Revisa tu internet e inténtalo de nuevo.';
  }
  const { status, code, detail } = error.problem;
  if (MESSAGES[code]) return MESSAGES[code];
  // 409/422: el backend explica el motivo (arriendo activo, solicitud ya enviada…).
  if ((status === 409 || status === 422) && detail) return detail;
  if (status === 409) {
    return 'No puedes eliminar tus datos mientras tengas un arriendo activo o una solicitud en curso.';
  }
  return 'Algo salió mal. Inténtalo de nuevo en un momento.';
}

const MONTHS = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
];

/** "el 14 de diciembre a las 3:05 p. m." (sin punto final: "p. m." ya lo lleva). */
export function formatDeadline(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'dentro de 48 horas';
  const hours = date.getHours();
  const minutes = String(date.getMinutes()).padStart(2, '0');
  const suffix = hours < 12 ? 'a. m.' : 'p. m.';
  return `el ${date.getDate()} de ${MONTHS[date.getMonth()]} a las ${hours % 12 || 12}:${minutes} ${suffix}`;
}
