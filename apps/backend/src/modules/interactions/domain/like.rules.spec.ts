import { DomainErrorCode } from '@arriendos/api-types';
import { LikeRuleError, validateCreateLike } from './like.rules';

describe('interactions/domain: reglas para crear un like (BR-09, BR-10, BR-19)', () => {
  const base = {
    rulesConfirmed: true,
    propertyExists: true,
    propertyStatus: 'AVAILABLE',
    propertyLandlordId: '10',
    tenantId: '20',
    tenantRole: 'TENANT',
    tenantStatus: 'ACTIVE',
    profileScore: 80,
  };

  it('permite crear un like cuando se cumplen todas las precondiciones', () => {
    expect(() => validateCreateLike(base)).not.toThrow();
  });

  it('rechaza sin rulesConfirmed con BR_09_RULES_NOT_CONFIRMED (BR-09)', () => {
    try {
      validateCreateLike({ ...base, rulesConfirmed: false });
      fail('debió lanzar');
    } catch (error) {
      expect(error).toBeInstanceOf(LikeRuleError);
      expect((error as LikeRuleError).code).toBe(DomainErrorCode.BR_09_RULES_NOT_CONFIRMED);
    }
  });

  it('rechaza like a propiedad propia con BR_33_SELF_INTERACTION_FORBIDDEN', () => {
    try {
      validateCreateLike({ ...base, propertyLandlordId: '20', tenantId: '20' });
      fail('debió lanzar');
    } catch (error) {
      expect((error as LikeRuleError).code).toBe(DomainErrorCode.BR_33_SELF_INTERACTION_FORBIDDEN);
    }
  });

  it('rechaza cuenta que no está ACTIVE con BR_21_ACCOUNT_SUSPENDED', () => {
    try {
      validateCreateLike({ ...base, tenantStatus: 'SUSPENDED' });
      fail('debió lanzar');
    } catch (error) {
      expect((error as LikeRuleError).code).toBe(DomainErrorCode.BR_21_ACCOUNT_SUSPENDED);
    }

    try {
      validateCreateLike({ ...base, tenantStatus: 'BLOCKED' });
      fail('debió lanzar');
    } catch (error) {
      expect((error as LikeRuleError).code).toBe(DomainErrorCode.BR_21_ACCOUNT_SUSPENDED);
    }
  });

  it('rechaza rol distinto de TENANT con ROLE_FORBIDDEN', () => {
    try {
      validateCreateLike({ ...base, tenantRole: 'LANDLORD' });
      fail('debió lanzar');
    } catch (error) {
      expect((error as LikeRuleError).code).toBe('ROLE_FORBIDDEN');
    }
  });

  it('rechaza tenant sin profileScore con BR_46_SURVEY_INCOMPLETE (BR-19)', () => {
    try {
      validateCreateLike({ ...base, profileScore: null });
      fail('debió lanzar');
    } catch (error) {
      expect((error as LikeRuleError).code).toBe(DomainErrorCode.BR_46_SURVEY_INCOMPLETE);
    }
  });

  it('rechaza propiedad inexistente con RESOURCE_NOT_FOUND', () => {
    try {
      validateCreateLike({ ...base, propertyExists: false });
      fail('debió lanzar');
    } catch (error) {
      expect((error as LikeRuleError).code).toBe(DomainErrorCode.RESOURCE_NOT_FOUND);
    }
  });

  it('rechaza propiedad que no está AVAILABLE con PROPERTY_NOT_AVAILABLE', () => {
    try {
      validateCreateLike({ ...base, propertyStatus: 'OCCUPIED' });
      fail('debió lanzar');
    } catch (error) {
      expect((error as LikeRuleError).code).toBe('PROPERTY_NOT_AVAILABLE');
    }
  });
});
