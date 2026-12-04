import {
  PROPERTY_CONDITIONS,
  PROPERTY_LIGHTING_LEVELS,
  PROPERTY_SECURITY_LEVELS,
  calculatePropertyScore,
  type PropertyScoreInput,
} from './property.score';

const base: PropertyScoreInput = {
  price: 1_000_000,
  neighborhoodAvgPrice: 1_000_000,
  comparableCount: 10,
  bedrooms: 2,
  bathrooms: 2,
  hasLivingRoom: true,
  hasDiningRoom: true,
  hasParking: true,
  condition: 'NEW_OR_REMODELED',
  lighting: 'EXCELLENT',
  security: 'FULL',
};

const withPrice = (price: number, overrides: Partial<PropertyScoreInput> = {}): PropertyScoreInput => ({
  ...base,
  price,
  ...overrides,
});

// Otros componentes al máximo: espacios 25 + estado 15 + iluminación 10 + seguridad 10
const MAX_OTHERS = 60;

describe('scoring/domain: calculatePropertyScore', () => {
  describe('precio vs promedio del barrio (40 pts)', () => {
    it('ratio <= 85% da 40 de precio', () => {
      expect(calculatePropertyScore(withPrice(850_000))).toBe(40 + MAX_OTHERS);
      expect(calculatePropertyScore(withPrice(400_000))).toBe(40 + MAX_OTHERS);
    });

    it('frontera 85% exacta sigue dando 40; por encima da 34', () => {
      expect(calculatePropertyScore(withPrice(850_000))).toBe(40 + MAX_OTHERS);
      expect(calculatePropertyScore(withPrice(850_001))).toBe(34 + MAX_OTHERS);
    });

    it('ratio > 85% a 95% da 34 de precio', () => {
      expect(calculatePropertyScore(withPrice(900_000))).toBe(34 + MAX_OTHERS);
      expect(calculatePropertyScore(withPrice(950_000))).toBe(34 + MAX_OTHERS);
    });

    it('frontera 95% exacta da 34; por encima da 26', () => {
      expect(calculatePropertyScore(withPrice(950_000))).toBe(34 + MAX_OTHERS);
      expect(calculatePropertyScore(withPrice(950_001))).toBe(26 + MAX_OTHERS);
    });

    it('ratio > 95% a 105% da 26 de precio', () => {
      expect(calculatePropertyScore(withPrice(1_000_000))).toBe(26 + MAX_OTHERS);
      expect(calculatePropertyScore(withPrice(1_050_000))).toBe(26 + MAX_OTHERS);
    });

    it('frontera 105% exacta da 26; por encima da 15', () => {
      expect(calculatePropertyScore(withPrice(1_050_000))).toBe(26 + MAX_OTHERS);
      expect(calculatePropertyScore(withPrice(1_050_001))).toBe(15 + MAX_OTHERS);
    });

    it('ratio > 105% a 120% da 15 de precio', () => {
      expect(calculatePropertyScore(withPrice(1_100_000))).toBe(15 + MAX_OTHERS);
      expect(calculatePropertyScore(withPrice(1_200_000))).toBe(15 + MAX_OTHERS);
    });

    it('frontera 120% exacta da 15; por encima da 4', () => {
      expect(calculatePropertyScore(withPrice(1_200_000))).toBe(15 + MAX_OTHERS);
      expect(calculatePropertyScore(withPrice(1_200_001))).toBe(4 + MAX_OTHERS);
    });

    it('ratio > 120% da 4 de precio', () => {
      expect(calculatePropertyScore(withPrice(2_000_000))).toBe(4 + MAX_OTHERS);
    });

    it('menos de 5 comparables da 26 sin mirar el ratio', () => {
      expect(calculatePropertyScore(withPrice(2_000_000, { comparableCount: 4 }))).toBe(26 + MAX_OTHERS);
      expect(calculatePropertyScore(withPrice(500_000, { comparableCount: 0 }))).toBe(26 + MAX_OTHERS);
    });

    it('promedio nulo o cero da 26 sin mirar el ratio', () => {
      expect(calculatePropertyScore(withPrice(2_000_000, { neighborhoodAvgPrice: null }))).toBe(26 + MAX_OTHERS);
      expect(calculatePropertyScore(withPrice(2_000_000, { neighborhoodAvgPrice: 0 }))).toBe(26 + MAX_OTHERS);
    });
  });

  describe('espacios (25 pts)', () => {
    it('habitaciones >= 2 suma 6; por debajo suma 0', () => {
      expect(calculatePropertyScore(withPrice(1_000_000, { bedrooms: 2 }))).toBe(26 + 6 + 5 + 4 + 4 + 6 + 15 + 10 + 10);
      expect(calculatePropertyScore(withPrice(1_000_000, { bedrooms: 1 }))).toBe(26 + 0 + 5 + 4 + 4 + 6 + 15 + 10 + 10);
    });

    it('baños >= 2 suma 5; por debajo suma 0', () => {
      expect(calculatePropertyScore(withPrice(1_000_000, { bathrooms: 2 }))).toBe(26 + 6 + 5 + 4 + 4 + 6 + 15 + 10 + 10);
      expect(calculatePropertyScore(withPrice(1_000_000, { bathrooms: 1 }))).toBe(26 + 6 + 0 + 4 + 4 + 6 + 15 + 10 + 10);
    });

    it('sala suma 4; sin sala suma 0', () => {
      expect(calculatePropertyScore(withPrice(1_000_000, { hasLivingRoom: true }))).toBe(26 + 6 + 5 + 4 + 4 + 6 + 15 + 10 + 10);
      expect(calculatePropertyScore(withPrice(1_000_000, { hasLivingRoom: false }))).toBe(26 + 6 + 5 + 0 + 4 + 6 + 15 + 10 + 10);
    });

    it('comedor suma 4; sin comedor suma 0', () => {
      expect(calculatePropertyScore(withPrice(1_000_000, { hasDiningRoom: true }))).toBe(26 + 6 + 5 + 4 + 4 + 6 + 15 + 10 + 10);
      expect(calculatePropertyScore(withPrice(1_000_000, { hasDiningRoom: false }))).toBe(26 + 6 + 5 + 4 + 0 + 6 + 15 + 10 + 10);
    });

    it('parqueadero suma 6; sin parqueadero suma 0', () => {
      expect(calculatePropertyScore(withPrice(1_000_000, { hasParking: true }))).toBe(26 + 6 + 5 + 4 + 4 + 6 + 15 + 10 + 10);
      expect(calculatePropertyScore(withPrice(1_000_000, { hasParking: false }))).toBe(26 + 6 + 5 + 4 + 4 + 0 + 15 + 10 + 10);
    });

    it('todos los espacios en cero da 0 de espacios', () => {
      expect(
        calculatePropertyScore(
          withPrice(1_000_000, {
            bedrooms: 1,
            bathrooms: 1,
            hasLivingRoom: false,
            hasDiningRoom: false,
            hasParking: false,
          }),
        ),
      ).toBe(26 + 0 + 15 + 10 + 10);
    });
  });

  describe('estado del inmueble (15 pts)', () => {
    const expectedByCondition: Record<(typeof PROPERTY_CONDITIONS)[number], number> = {
      NEW_OR_REMODELED: 15,
      GOOD: 10,
      REGULAR: 5,
    };

    it.each(PROPERTY_CONDITIONS)('condition %s da los puntos esperados', (condition) => {
      expect(calculatePropertyScore(withPrice(1_000_000, { condition }))).toBe(26 + 25 + expectedByCondition[condition] + 10 + 10);
    });

    it('cubre todos los valores del enum condition', () => {
      expect(Object.keys(expectedByCondition).sort()).toEqual([...PROPERTY_CONDITIONS].sort());
      expect(PROPERTY_CONDITIONS).toHaveLength(3);
    });
  });

  describe('iluminación y acabados (10 pts)', () => {
    const expectedByLighting: Record<(typeof PROPERTY_LIGHTING_LEVELS)[number], number> = {
      EXCELLENT: 10,
      GOOD: 7,
      BASIC: 3,
    };

    it.each(PROPERTY_LIGHTING_LEVELS)('lighting %s da los puntos esperados', (lighting) => {
      expect(calculatePropertyScore(withPrice(1_000_000, { lighting }))).toBe(26 + 25 + 15 + expectedByLighting[lighting] + 10);
    });

    it('cubre todos los valores del enum lighting', () => {
      expect(Object.keys(expectedByLighting).sort()).toEqual([...PROPERTY_LIGHTING_LEVELS].sort());
      expect(PROPERTY_LIGHTING_LEVELS).toHaveLength(3);
    });
  });

  describe('seguridad y transporte (10 pts)', () => {
    const expectedBySecurity: Record<(typeof PROPERTY_SECURITY_LEVELS)[number], number> = {
      FULL: 10,
      PARTIAL: 6,
      BASIC: 3,
    };

    it.each(PROPERTY_SECURITY_LEVELS)('security %s da los puntos esperados', (security) => {
      expect(calculatePropertyScore(withPrice(1_000_000, { security }))).toBe(26 + 25 + 15 + 10 + expectedBySecurity[security]);
    });

    it('cubre todos los valores del enum security', () => {
      expect(Object.keys(expectedBySecurity).sort()).toEqual([...PROPERTY_SECURITY_LEVELS].sort());
      expect(PROPERTY_SECURITY_LEVELS).toHaveLength(3);
    });
  });

  describe('suma máxima y mínima', () => {
    it('suma máxima 100', () => {
      expect(calculatePropertyScore(withPrice(850_000))).toBe(100);
      expect(calculatePropertyScore(withPrice(400_000))).toBe(100);
    });

    it('suma mínima 15 (precio 4 + espacios 0 + regular 5 + básico 3 + básica 3)', () => {
      expect(
        calculatePropertyScore(
          withPrice(2_000_000, {
            bedrooms: 1,
            bathrooms: 1,
            hasLivingRoom: false,
            hasDiningRoom: false,
            hasParking: false,
            condition: 'REGULAR',
            lighting: 'BASIC',
            security: 'BASIC',
          }),
        ),
      ).toBe(15);
    });

    it('siempre devuelve un entero en [0, 100]', () => {
      const score = calculatePropertyScore(base);
      expect(Number.isInteger(score)).toBe(true);
      expect(score).toBeGreaterThanOrEqual(0);
      expect(score).toBeLessThanOrEqual(100);
    });
  });
});
