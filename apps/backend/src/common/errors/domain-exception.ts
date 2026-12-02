import { HttpException, HttpStatus } from '@nestjs/common';
import { DomainErrorCode } from '@arriendos/api-types';

/**
 * Códigos que aún no existen en packages/api-types (propuestos a Santiago).
 * Se mantienen aquí para no editar contratos compartidos sin acordarlo.
 */
export const AuthErrorCode = {
  AUTH_UNAUTHENTICATED: 'AUTH_UNAUTHENTICATED',
  AUTH_FORBIDDEN_ROLE: 'AUTH_FORBIDDEN_ROLE',
  AUTH_REFRESH_TOKEN_INVALID: 'AUTH_REFRESH_TOKEN_INVALID',
  AUTH_REFRESH_TOKEN_REUSED: 'AUTH_REFRESH_TOKEN_REUSED',
  AUTH_SELECTION_TOKEN_INVALID: 'AUTH_SELECTION_TOKEN_INVALID',
  AUTH_GOOGLE_TOKEN_INVALID: 'AUTH_GOOGLE_TOKEN_INVALID',
} as const;

export type AuthErrorCode = (typeof AuthErrorCode)[keyof typeof AuthErrorCode];

/** Códigos de R2 (solicitudes oficiales) y R4 (swipe) pendientes de pasar a packages/api-types. */
export const InteractionsErrorCode = {
  BR_40_RULES_NOT_CONFIRMED: 'BR_40_RULES_NOT_CONFIRMED',
  BR_48_PROPERTY_NOT_AVAILABLE: 'BR_48_PROPERTY_NOT_AVAILABLE',
  OFFICIAL_REQUEST_ALREADY_ACTIVE: 'OFFICIAL_REQUEST_ALREADY_ACTIVE',
  /** R4: segundo swipe sobre el mismo inmueble. Respuesta 409 uniforme (RNF-12). */
  SWIPE_ALREADY_RECORDED: 'SWIPE_ALREADY_RECORDED',
} as const;

export type InteractionsErrorCode =
  (typeof InteractionsErrorCode)[keyof typeof InteractionsErrorCode];

/** Códigos de R3 (verificación documental) pendientes de pasar a packages/api-types. */
export const VerificationErrorCode = {
  VERIFICATION_TARGET_NOT_ALLOWED: 'VERIFICATION_TARGET_NOT_ALLOWED',
  VERIFICATION_ALREADY_VERIFIED: 'VERIFICATION_ALREADY_VERIFIED',
  VERIFICATION_REQUEST_ALREADY_OPEN: 'VERIFICATION_REQUEST_ALREADY_OPEN',
} as const;

export type VerificationErrorCode =
  (typeof VerificationErrorCode)[keyof typeof VerificationErrorCode];

/** Códigos de R5 (arriendos y calificaciones) pendientes de pasar a packages/api-types. */
export const LeasesErrorCode = {
  OFFICIAL_REQUEST_NOT_ACTIVE: 'OFFICIAL_REQUEST_NOT_ACTIVE',
  LEASE_ALREADY_EXISTS: 'LEASE_ALREADY_EXISTS',
  LEASE_INVALID_STATE: 'LEASE_INVALID_STATE',
  LEASE_ACTIVE_CONFLICT: 'LEASE_ACTIVE_CONFLICT',
  LEASE_INVALID_DATES: 'LEASE_INVALID_DATES',
  BR_41_LEASE_NOT_ENDED: 'BR_41_LEASE_NOT_ENDED',
  RATING_ALREADY_SUBMITTED: 'RATING_ALREADY_SUBMITTED',
} as const;

export type LeasesErrorCode = (typeof LeasesErrorCode)[keyof typeof LeasesErrorCode];

/** Excepción con cuerpo compatible con ProblemDetailsFilter (RFC 9457). */
export class DomainException extends HttpException {
  constructor(
    status: HttpStatus,
    public readonly code:
      | DomainErrorCode
      | AuthErrorCode
      | InteractionsErrorCode
      | VerificationErrorCode
      | LeasesErrorCode,
    title: string,
    detail: string,
  ) {
    super({ code, title, detail }, status);
  }
}
