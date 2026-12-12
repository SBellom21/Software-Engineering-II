import { DomainErrorCode, RuleType } from '@arriendos/api-types';
import { ApiProblemError, apiRequest } from '../../services/api-client';

export interface PropertyRule {
  ruleType: RuleType;
  value: string;
}

/** Lo que el modal necesita del inmueble. Sale de la búsqueda o del detalle (properties). */
export interface RulesProperty {
  id: string;
  type: 'APARTMENT' | 'HOUSE';
  neighborhood: string;
  price: number;
  rules: PropertyRule[];
}

/**
 * Respuesta de POST /official-requests (rama feat/solicitudes-oficiales de Edwin).
 * TODO(R2): reemplazar por el DTO de packages/api-types cuando Santiago lo publique.
 */
export interface OfficialRequest {
  id: string;
  tenantId: string;
  propertyId: string;
  origin: 'SEARCH';
  sentBy: 'TENANT';
  status: string;
  rulesConfirmed: true;
  createdAt: string;
}

/** BR-09/BR-40: solo se envía con las reglas confirmadas. */
export function sendOfficialRequest(propertyId: string): Promise<OfficialRequest> {
  return apiRequest<OfficialRequest>('/official-requests', {
    method: 'POST',
    body: { propertyId, rulesConfirmed: true },
  });
}

export function isSessionExpired(error: unknown): boolean {
  return error instanceof ApiProblemError && error.problem.status === 401;
}

// Códigos del módulo interactions de Edwin que aún no están en api-types.
const MESSAGES: Record<string, string> = {
  OFFICIAL_REQUEST_ALREADY_ACTIVE: 'Ya enviaste una solicitud a este inmueble.',
  BR_48_PROPERTY_NOT_AVAILABLE: 'Este inmueble ya no recibe solicitudes.',
  BR_40_RULES_NOT_CONFIRMED: 'Debes confirmar las reglas del inmueble para enviar la solicitud.',
  [DomainErrorCode.BR_09_RULES_NOT_CONFIRMED]:
    'Debes confirmar las reglas del inmueble para enviar la solicitud.',
  [DomainErrorCode.BR_33_SELF_INTERACTION_FORBIDDEN]:
    'No puedes enviar solicitudes a tus propios inmuebles.',
  [DomainErrorCode.RESOURCE_NOT_FOUND]: 'Este inmueble ya no existe.',
  [DomainErrorCode.AUTH_FORBIDDEN_ROLE]: 'Solo los perfiles de arrendatario envían solicitudes.',
  [DomainErrorCode.AUTH_UNAUTHENTICATED]: 'Tu sesión venció. Inicia sesión de nuevo.',
  [DomainErrorCode.BR_21_ACCOUNT_SUSPENDED]: 'Tu cuenta está suspendida o bloqueada.',
};

export function getRequestErrorMessage(error: unknown): string {
  if (!(error instanceof ApiProblemError)) {
    return 'No pudimos conectarnos. Revisa tu internet e inténtalo de nuevo.';
  }
  return MESSAGES[error.problem.code] ?? 'Algo salió mal. Inténtalo de nuevo en un momento.';
}
