import { PropertySurveyAnswers } from '@arriendos/api-types';
import { calculatePropertyScore, DEFAULT_PROPERTY_WEIGHTS } from './scoring.calculator';

describe('calculatePropertyScore (TDD - BR-04, BR-35)', () => {
  const optimalProperty: PropertySurveyAnswers = {
    bedrooms: 3,
    bathrooms: 2,
    hasLivingRoom: true,
    hasDiningRoom: true,
    hasParking: true,
    physicalCondition: 'NEW_OR_REMODELED_LT_5Y',
    lightingAndFinishes: 'EXCELLENT',
    securityAndTransport: 'GUARD_24H_AND_TRANSIT',
  };

  it('retorna 100 cuando el canon es <= 85% del promedio zonal y tiene todos los espacios', () => {
    expect(calculatePropertyScore(optimalProperty, 1700000, 2000000, DEFAULT_PROPERTY_WEIGHTS)).toBe(
      100,
    );
  });

  it('penaliza canon > 120% del promedio zonal y espacios ausentes', () => {
    const basicProperty: PropertySurveyAnswers = {
      bedrooms: 1,
      bathrooms: 1,
      hasLivingRoom: false,
      hasDiningRoom: false,
      hasParking: false,
      physicalCondition: 'REGULAR_GT_15Y',
      lightingAndFinishes: 'BASIC',
      securityAndTransport: 'BASIC',
    };
    expect(calculatePropertyScore(basicProperty, 2600000, 2000000, DEFAULT_PROPERTY_WEIGHTS)).toBe(
      15,
    );
  });

  it('usa relación neutra (LE_105) si zoneAvgPrice <= 0 sin lanzar NaN', () => {
    expect(calculatePropertyScore(optimalProperty, 1500000, 0, DEFAULT_PROPERTY_WEIGHTS)).toBe(86);
  });

  it('evalúa correctamente los tramos intermedios de relación canon/promedio zonal (LE_95, LE_105, LE_120)', () => {
    expect(calculatePropertyScore(optimalProperty, 1800000, 2000000)).toBe(94); // 90% -> LE_95 (34)
    expect(calculatePropertyScore(optimalProperty, 2000000, 2000000)).toBe(86); // 100% -> LE_105 (26)
    expect(calculatePropertyScore(optimalProperty, 2200000, 2000000)).toBe(75); // 110% -> LE_120 (15)
  });
});
