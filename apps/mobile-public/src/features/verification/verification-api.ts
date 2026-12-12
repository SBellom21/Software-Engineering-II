import { DomainErrorCode } from '@arriendos/api-types';
import { ApiProblemError, apiRequest } from '../../services/api-client';

export type VerificationTarget = 'USER' | 'PROPERTY';

/**
 * Respuesta de POST /users/me/verification-requests (rama feat/verificacion de Edwin).
 * TODO(R3): reemplazar por el DTO de packages/api-types cuando Santiago lo publique.
 */
export interface VerificationRequest {
  id: string;
  ticketCode: string;
  target: VerificationTarget;
  propertyId: string | null;
  status: string;
  submittedAt: string;
  requiredDocuments: string[];
  mailto: { to: string; subject: string; body: string; url: string };
}

export interface Me {
  id: string;
  email: string;
  role: string;
  verified: boolean;
}

declare const process: { env: Record<string, string | undefined> };

/** Buzón de verificación. Debe coincidir con GMAIL_INBOX_ADDRESS del backend. */
export const VERIFICATION_INBOX =
  process.env.EXPO_PUBLIC_VERIFICATION_EMAIL || 'verificaciones@arriendosbogota.co';

/** Documentos que pide el plan (RF-07); los mismos que devuelve el backend. */
export const REQUIRED_DOCUMENTS: Record<VerificationTarget, string[]> = {
  USER: [
    'Cédula de ciudadanía (ambas caras)',
    'Certificado laboral o extractos bancarios de los últimos 3 meses',
  ],
  PROPERTY: [
    'Cédula del arrendador o propietario',
    'Certificado de Tradición y Libertad (máximo 30 días) o escritura pública',
    'Recibo de servicio público reciente',
  ],
};

export function fetchMe(): Promise<Me> {
  return apiRequest<Me>('/users/me');
}

export function createVerificationRequest(
  target: VerificationTarget,
  propertyId?: string,
): Promise<VerificationRequest> {
  return apiRequest<VerificationRequest>('/users/me/verification-requests', {
    method: 'POST',
    body: target === 'PROPERTY' ? { target, propertyId } : { target },
  });
}

/**
 * Arma el mismo correo que el backend. Sirve cuando la solicitud ya estaba abierta (409):
 * el backend solo devuelve el radicado en el mensaje, no el enlace mailto.
 */
export function buildMailto(ticketCode: string, target: VerificationTarget, email?: string) {
  const subject = `${ticketCode} - Verificación ${target === 'USER' ? 'de usuario' : 'de inmueble'}`;
  const body = [
    `Radicado: ${ticketCode}`,
    '',
    'Adjunto los siguientes documentos:',
    ...REQUIRED_DOCUMENTS[target].map((doc) => `- ${doc}`),
    '',
    'Formatos aceptados: PDF, JPG o PNG de máximo 15 MB cada uno.',
    email
      ? `Envía este correo desde ${email}, el correo de tu cuenta, y no cambies el asunto.`
      : 'Envía este correo desde el correo de tu cuenta y no cambies el asunto.',
  ].join('\n');
  const to = VERIFICATION_INBOX;
  return {
    to,
    subject,
    body,
    url: `mailto:${to}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`,
  };
}

export function problemCode(error: unknown): string | null {
  return error instanceof ApiProblemError ? error.problem.code : null;
}

/** Saca el radicado VER-YYYY-NNNNN del mensaje "Ya tienes la solicitud ... abierta". */
export function ticketFromProblem(error: unknown): string | null {
  if (!(error instanceof ApiProblemError)) return null;
  return /VER-\d{4}-\d{5}/.exec(error.problem.detail ?? '')?.[0] ?? null;
}

export function isSessionExpired(error: unknown): boolean {
  return error instanceof ApiProblemError && error.problem.status === 401;
}

const MESSAGES: Record<string, string> = {
  VERIFICATION_TARGET_NOT_ALLOWED: 'Este tipo de verificación no está disponible para tu perfil.',
  [DomainErrorCode.RESOURCE_NOT_FOUND]: 'El inmueble no existe o no es tuyo.',
  [DomainErrorCode.AUTH_UNAUTHENTICATED]: 'Tu sesión venció. Inicia sesión de nuevo.',
  [DomainErrorCode.BR_21_ACCOUNT_SUSPENDED]: 'Tu cuenta está suspendida o bloqueada.',
};

export function getVerificationErrorMessage(error: unknown): string {
  if (!(error instanceof ApiProblemError)) {
    return 'No pudimos conectarnos. Revisa tu internet e inténtalo de nuevo.';
  }
  return MESSAGES[error.problem.code] ?? 'Algo salió mal. Inténtalo de nuevo en un momento.';
}
