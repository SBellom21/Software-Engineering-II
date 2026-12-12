import { DomainErrorCode } from '@arriendos/api-types';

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

export function assertDecisionAllowed(currentStatus: string, decision: DecisionValue): void {
  if (decision !== 'ACCEPTED' && decision !== 'REJECTED') {
    throw new DecisionError(DomainErrorCode.VALIDATION_ERROR, 'Decisión no válida.');
  }
  if (currentStatus !== 'PENDING') {
    throw new DecisionError(
      DomainErrorCode.BR_49_DECISION_IMMUTABLE,
      'La decisión sobre este like ya fue tomada y es inmutable.',
    );
  }
}
