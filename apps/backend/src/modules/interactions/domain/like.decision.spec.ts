import { DomainErrorCode } from '@arriendos/api-types';
import { DecisionError, assertDecisionAllowed } from './like.decision';

describe('interactions/domain: máquina de estados de la decisión (BR-12, BR-49)', () => {
  it('permite decidir un like PENDING', () => {
    expect(() => assertDecisionAllowed('PENDING', 'ACCEPTED')).not.toThrow();
    expect(() => assertDecisionAllowed('PENDING', 'REJECTED')).not.toThrow();
  });

  it('rechaza decidir un like ya ACCEPTED con BR_49_DECISION_IMMUTABLE', () => {
    try {
      assertDecisionAllowed('ACCEPTED', 'REJECTED');
      fail('debió lanzar');
    } catch (error) {
      expect(error).toBeInstanceOf(DecisionError);
      expect((error as DecisionError).code).toBe(DomainErrorCode.BR_49_DECISION_IMMUTABLE);
    }
  });

  it('rechaza reject -> accept: un like REJECTED no puede aceptarse (inmutabilidad)', () => {
    try {
      assertDecisionAllowed('REJECTED', 'ACCEPTED');
      fail('debió lanzar');
    } catch (error) {
      expect((error as DecisionError).code).toBe(DomainErrorCode.BR_49_DECISION_IMMUTABLE);
    }
  });

  it('rechaza reject sobre un like ya REJECTED', () => {
    expect(() => assertDecisionAllowed('REJECTED', 'REJECTED')).toThrow(DecisionError);
  });

  it('rechaza un estado desconocido con BR_49_DECISION_IMMUTABLE', () => {
    expect(() => assertDecisionAllowed('CANCELLED', 'ACCEPTED')).toThrow(DecisionError);
  });
});
