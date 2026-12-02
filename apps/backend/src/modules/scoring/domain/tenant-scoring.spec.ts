import { TenantSurveyAnswers } from '@arriendos/api-types';
import { calculateTenantScore, DEFAULT_TENANT_WEIGHTS } from './scoring.calculator';

describe('calculateTenantScore (TDD - BR-03, BR-34)', () => {
  it('retorna 100 cuando el arrendatario cumple el perfil óptimo en todas las dimensiones', () => {
    const optimal: TenantSurveyAnswers = {
      incomeToRentRatio: 'GE_3X',
      employmentStability: 'INDEFINITE_OR_PENSION',
      employmentTenure: 'GE_2Y',
      guarantorSupport: 'REAL_ESTATE_OR_POLICY',
      rentalHistory: 'GE_2_REFS',
    };
    expect(calculateTenantScore(optimal, DEFAULT_TENANT_WEIGHTS)).toBe(100);
  });

  it('retorna el puntaje mínimo esperado (12) con perfil básico sin codeudor', () => {
    const minimal: TenantSurveyAnswers = {
      incomeToRentRatio: 'LT_1_5X',
      employmentStability: 'OTHER',
      employmentTenure: 'LT_6M',
      guarantorSupport: 'NONE',
      rentalHistory: 'FIRST_RENTAL',
    };
    expect(calculateTenantScore(minimal, DEFAULT_TENANT_WEIGHTS)).toBe(12);
  });

  it('acota el resultado a [0, 100] aunque se configuren pesos extremos (BR-03)', () => {
    const optimal: TenantSurveyAnswers = {
      incomeToRentRatio: 'GE_3X',
      employmentStability: 'INDEFINITE_OR_PENSION',
      employmentTenure: 'GE_2Y',
      guarantorSupport: 'REAL_ESTATE_OR_POLICY',
      rentalHistory: 'GE_2_REFS',
    };
    const extremeWeights = {
      ...DEFAULT_TENANT_WEIGHTS,
      incomeToRentRatio: { ...DEFAULT_TENANT_WEIGHTS.incomeToRentRatio, GE_3X: 150 },
    };
    expect(calculateTenantScore(optimal, extremeWeights)).toBe(100);
  });
});