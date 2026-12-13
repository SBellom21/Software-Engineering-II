import { DomainErrorCode } from '@arriendos/api-types';
import { LikeRuleError, validateCreateLike } from './like.rules';

describe('validateCreateLike (BR-09, BR-33, BR-48)', () => {
  const base = {
    rulesConfirmed: true,
    propertyExists: true,
    propertyStatus: 'AVAILABLE',
    isSelfProperty: false,
    tenantRole: 'TENANT',
    tenantStatus: 'ACTIVE',
  };

  it('permite registrar like cuando cumple todas las reglas', () => {
    expect(() => validateCreateLike(base)).not.toThrow();
  });

  it('rechaza si no confirmó las reglas (BR-09)', () => {
    expect(() => validateCreateLike({ ...base, rulesConfirmed: false })).toThrow(LikeRuleError);
    try {
      validateCreateLike({ ...base, rulesConfirmed: false });
    } catch (e) {
      expect((e as LikeRuleError).code).toBe(DomainErrorCode.BR_09_RULES_NOT_CONFIRMED);
    }
  });

  it('rechaza auto-interacción sobre inmueble propio (BR-33)', () => {
    try {
      validateCreateLike({ ...base, isSelfProperty: true });
      fail('debía fallar');
    } catch (e) {
      expect((e as LikeRuleError).code).toBe(DomainErrorCode.BR_33_SELF_INTERACTION_FORBIDDEN);
    }
  });

  it('rechaza si el inmueble no está AVAILABLE (BR-48)', () => {
    try {
      validateCreateLike({ ...base, propertyStatus: 'OCCUPIED' });
      fail('debía fallar');
    } catch (e) {
      expect((e as LikeRuleError).code).toBe(DomainErrorCode.BR_48_PROPERTY_NOT_AVAILABLE);
    }
  });
});
