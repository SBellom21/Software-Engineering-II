import { DomainErrorCode } from '@arriendos/api-types';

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
  isSelfProperty: boolean;
  tenantRole: string;
  tenantStatus: string;
}

export function validateCreateLike(input: CreateLikeInput): void {
  if (!input.rulesConfirmed) {
    throw new LikeRuleError(
      DomainErrorCode.BR_09_RULES_NOT_CONFIRMED,
      'Debes confirmar las reglas del inmueble antes de dar Me gusta.',
    );
  }
  if (!input.propertyExists) {
    throw new LikeRuleError(DomainErrorCode.RESOURCE_NOT_FOUND, 'El inmueble no existe.');
  }
  if (input.tenantRole !== 'TENANT') {
    throw new LikeRuleError(
      DomainErrorCode.AUTH_FORBIDDEN_ROLE,
      'Solo los inquilinos pueden dar Me gusta.',
    );
  }
  if (input.tenantStatus !== 'ACTIVE') {
    throw new LikeRuleError(
      DomainErrorCode.BR_21_ACCOUNT_SUSPENDED,
      'Tu cuenta no está activa para interactuar.',
    );
  }
  if (input.isSelfProperty) {
    throw new LikeRuleError(
      DomainErrorCode.BR_33_SELF_INTERACTION_FORBIDDEN,
      'No puedes dar Me gusta a tu propio inmueble.',
    );
  }
  if (input.propertyStatus !== 'AVAILABLE') {
    throw new LikeRuleError(
      DomainErrorCode.BR_48_PROPERTY_NOT_AVAILABLE,
      'El inmueble ya no está disponible.',
    );
  }
}
