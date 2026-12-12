import { DomainErrorCode } from '@arriendos/api-types';
import { assertDecisionAllowed, DecisionError } from './like.decision';

describe('assertDecisionAllowed (BR-49)', () => {
  it('permite pasar de PENDING a ACCEPTED o REJECTED', () => {
    expect(() => assertDecisionAllowed('PENDING', 'ACCEPTED')).not.toThrow();
    expect(() => assertDecisionAllowed('PENDING', 'REJECTED')).not.toThrow();
  });

  it('bloquea cambiar una decisión ya tomada (BR-49)', () => {
    for (const status of ['ACCEPTED', 'REJECTED']) {
      try {
        assertDecisionAllowed(status, 'ACCEPTED');
        fail('debía lanzar DecisionError');
      } catch (e) {
        expect(e).toBeInstanceOf(DecisionError);
        expect((e as DecisionError).code).toBe(DomainErrorCode.BR_49_DECISION_IMMUTABLE);
      }
    }
  });
});
