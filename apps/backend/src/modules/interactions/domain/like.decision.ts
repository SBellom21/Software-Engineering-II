import { DomainErrorCode } from '@arriendos/api-types';

/** Error de dominio puro: el servicio lo traduce a problem+json (RFC 9457). */
export class DecisionError extends Error {
  constructor(
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'DecisionError';
  }
}

export type DecisionValue = 'ACCEPTED' | 'REJECTED';

/**
 * Máquina de estados de la decisión (BR-12, BR-49):
 * solo PENDING pasa a ACCEPTED o REJECTED. Cualquier otro estado
 * (incluido REJECTED -> ACCEPTED) es inmutable y se traduce a 409.
 * Se valida en el servicio ANTES de escribir; no depende del trigger.
 */
export function assertDecisionAllowed(currentStatus: string, decision: DecisionValue): void {
  if (decision !== 'ACCEPTED' && decision !== 'REJECTED') {
    throw new DecisionError(DomainErrorCode.VALIDATION_ERROR, 'Decisión no válida.');
  }
  if (currentStatus !== 'PENDING') {
    throw new DecisionError(
      DomainErrorCode.BR_49_DECISION_IMMUTABLE,
      'La decisión sobre este like ya fue tomada y no puede modificarse.',
    );
  }
}
