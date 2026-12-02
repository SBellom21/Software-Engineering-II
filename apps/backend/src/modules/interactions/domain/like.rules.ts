import { DomainErrorCode } from '@arriendos/api-types';

/** Error de dominio puro: el servicio lo traduce a problem+json (RFC 9457). */
export class LikeRuleError extends Error {
  constructor(
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'LikeRuleError';
  }
}

export interface CreateLikeInput {
  rulesConfirmed: boolean;
  propertyExists: boolean;
  propertyStatus: string;
  propertyLandlordId: string;
  tenantId: string;
  tenantRole: string;
  tenantStatus: string;
  profileScore: number | null;
}

/**
 * Precondiciones para registrar un like (BR-09, BR-10, BR-19):
 * rulesConfirmed, propiedad AVAILABLE, tenant con profileScore, cuenta ACTIVE,
 * rol TENANT y que el tenant no sea el dueño.
 * Lanza LikeRuleError; el servicio decide el status HTTP.
 */
export function validateCreateLike(input: CreateLikeInput): void {
  if (!input.rulesConfirmed) {
    throw new LikeRuleError(
      DomainErrorCode.BR_09_RULES_NOT_CONFIRMED,
      'Debes confirmar las reglas de la propiedad antes de registrar un like.',
    );
  }
  if (!input.propertyExists) {
    throw new LikeRuleError(DomainErrorCode.RESOURCE_NOT_FOUND, 'La propiedad no existe.');
  }
  if (input.tenantRole !== 'TENANT') {
    throw new LikeRuleError('ROLE_FORBIDDEN', 'Solo los arrendatarios pueden registrar un like.');
  }
  if (input.tenantStatus !== 'ACTIVE') {
    throw new LikeRuleError(
      DomainErrorCode.BR_21_ACCOUNT_SUSPENDED,
      'La cuenta no está activa y no puede interactuar.',
    );
  }
  if (input.propertyLandlordId === input.tenantId) {
    throw new LikeRuleError(
      DomainErrorCode.BR_33_SELF_INTERACTION_FORBIDDEN,
      'No puedes registrar un like sobre tu propia propiedad.',
    );
  }
  if (input.propertyStatus !== 'AVAILABLE') {
    throw new LikeRuleError(
      'PROPERTY_NOT_AVAILABLE',
      'La propiedad no está disponible para recibir likes.',
    );
  }
  if (input.profileScore === null) {
    throw new LikeRuleError(
      DomainErrorCode.BR_46_SURVEY_INCOMPLETE,
      'El arrendatario aún no tiene puntaje de perfil (BR-19).',
    );
  }
}
