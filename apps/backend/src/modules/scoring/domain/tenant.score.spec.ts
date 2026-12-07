import {
  GUARANTOR_BACKING,
  INCOME_STABILITY,
  RENTAL_HISTORY,
  TenantScoreError,
  calculateTenantScore,
  type TenantScoreInput,
} from './tenant.score';

const base: TenantScoreInput = {
  monthlyIncome: 3_000_000,
  targetRent: 1_000_000,
  incomeStability: 'OTHER',
  employmentMonths: 0,
  guarantor: 'NONE',
  rentalHistory: 'FIRST_TIME',
};

const withInput = (overrides: Partial<TenantScoreInput>): TenantScoreInput => ({
  ...base,
  ...overrides,
});

// Puntos de las bandas no variadas en cada suite (ratio 3 -> 40).
const RATIO_POINTS = 40;
const REST = { stability: 5, employment: 4, guarantor: 0, rental: 3 };
const REST_WITHOUT = {
  stability: RATIO_POINTS + REST.employment + REST.guarantor + REST.rental,
  guarantor: RATIO_POINTS + REST.stability + REST.employment + REST.rental,
  rental: RATIO_POINTS + REST.stability + REST.employment + REST.guarantor,
  employment: RATIO_POINTS + REST.stability + REST.guarantor + REST.rental,
};

describe('scoring/domain: calculateTenantScore', () => {
  describe('ingresos vs canon objetivo (40 pts)', () => {
    it('ratio >= 3 da 40', () => {
      expect(calculateTenantScore(withInput({ monthlyIncome: 3_000_000 }))).toBe(40 + 12);
      expect(calculateTenantScore(withInput({ monthlyIncome: 9_000_000 }))).toBe(40 + 12);
    });

    it('frontera 3 exacta da 40; por debajo da 28', () => {
      expect(calculateTenantScore(withInput({ monthlyIncome: 3_000_000 }))).toBe(40 + 12);
      expect(calculateTenantScore(withInput({ monthlyIncome: 2_999_999 }))).toBe(28 + 12);
    });

    it('ratio >= 2 y < 3 da 28', () => {
      expect(calculateTenantScore(withInput({ monthlyIncome: 2_500_000 }))).toBe(28 + 12);
      expect(calculateTenantScore(withInput({ monthlyIncome: 2_000_000 }))).toBe(28 + 12);
    });

    it('frontera 2 exacta da 28; por debajo da 15', () => {
      expect(calculateTenantScore(withInput({ monthlyIncome: 2_000_000 }))).toBe(28 + 12);
      expect(calculateTenantScore(withInput({ monthlyIncome: 1_999_999 }))).toBe(15 + 12);
    });

    it('ratio >= 1.5 y < 2 da 15', () => {
      expect(calculateTenantScore(withInput({ monthlyIncome: 1_750_000 }))).toBe(15 + 12);
      expect(calculateTenantScore(withInput({ monthlyIncome: 1_500_000 }))).toBe(15 + 12);
    });

    it('frontera 1.5 exacta da 15; por debajo da 0', () => {
      expect(calculateTenantScore(withInput({ monthlyIncome: 1_500_000 }))).toBe(15 + 12);
      expect(calculateTenantScore(withInput({ monthlyIncome: 1_499_999 }))).toBe(0 + 12);
    });

    it('ratio < 1.5 da 0', () => {
      expect(calculateTenantScore(withInput({ monthlyIncome: 1_000_000 }))).toBe(0 + 12);
    });
  });

  describe('estabilidad de ingresos (25 pts)', () => {
    it('cada valor del enum aporta los puntos de la escala', () => {
      const points: Record<(typeof INCOME_STABILITY)[number], number> = {
        INDEFINITE_CONTRACT: 25,
        PENSION: 25,
        FIXED_TERM_1Y_PLUS: 18,
        SELF_EMPLOYED_WITH_HISTORY: 15,
        OTHER: 5,
      };
      for (const value of INCOME_STABILITY) {
        const total = calculateTenantScore(withInput({ incomeStability: value }));
        expect(total).toBe(points[value] + REST_WITHOUT.stability);
      }
    });
  });

  describe('antigüedad laboral (15 pts)', () => {
    it('>= 24 meses da 15', () => {
      expect(calculateTenantScore(withInput({ employmentMonths: 24 }))).toBe(15 + REST_WITHOUT.employment);
      expect(calculateTenantScore(withInput({ employmentMonths: 60 }))).toBe(15 + REST_WITHOUT.employment);
    });

    it('frontera 24 exacta da 15; 23 da 10', () => {
      expect(calculateTenantScore(withInput({ employmentMonths: 24 }))).toBe(15 + REST_WITHOUT.employment);
      expect(calculateTenantScore(withInput({ employmentMonths: 23 }))).toBe(10 + REST_WITHOUT.employment);
    });

    it('>= 6 y < 24 meses da 10', () => {
      expect(calculateTenantScore(withInput({ employmentMonths: 12 }))).toBe(10 + REST_WITHOUT.employment);
      expect(calculateTenantScore(withInput({ employmentMonths: 6 }))).toBe(10 + REST_WITHOUT.employment);
    });

    it('frontera 6 exacta da 10; 5 da 4', () => {
      expect(calculateTenantScore(withInput({ employmentMonths: 6 }))).toBe(10 + REST_WITHOUT.employment);
      expect(calculateTenantScore(withInput({ employmentMonths: 5 }))).toBe(4 + REST_WITHOUT.employment);
    });

    it('< 6 meses da 4 (incluye 0)', () => {
      expect(calculateTenantScore(withInput({ employmentMonths: 0 }))).toBe(4 + REST_WITHOUT.employment);
      expect(calculateTenantScore(withInput({ employmentMonths: 3 }))).toBe(4 + REST_WITHOUT.employment);
    });
  });

  describe('respaldo (10 pts)', () => {
    it('cada valor del enum aporta los puntos de la escala', () => {
      const points: Record<(typeof GUARANTOR_BACKING)[number], number> = {
        PROPERTY_OR_POLICY: 10,
        INCOME: 6,
        NONE: 0,
      };
      for (const value of GUARANTOR_BACKING) {
        const total = calculateTenantScore(withInput({ guarantor: value }));
        expect(total).toBe(points[value] + REST_WITHOUT.guarantor);
      }
    });
  });

  describe('historial de arriendos (10 pts)', () => {
    it('cada valor del enum aporta los puntos de la escala', () => {
      const points: Record<(typeof RENTAL_HISTORY)[number], number> = {
        FIRST_TIME: 3,
        ONE_VERIFIED: 6,
        TWO_OR_MORE_VERIFIED: 10,
      };
      for (const value of RENTAL_HISTORY) {
        const total = calculateTenantScore(withInput({ rentalHistory: value }));
        expect(total).toBe(points[value] + REST_WITHOUT.rental);
      }
    });
  });

  describe('rango de salida', () => {
    it('la suma máxima de la escala es exactamente 100', () => {
      const max = calculateTenantScore({
        monthlyIncome: 3_000_000,
        targetRent: 1_000_000,
        incomeStability: 'INDEFINITE_CONTRACT',
        employmentMonths: 24,
        guarantor: 'PROPERTY_OR_POLICY',
        rentalHistory: 'TWO_OR_MORE_VERIFIED',
      });
      expect(max).toBe(100);
    });

    it('ninguna combinación sale de [0, 100]', () => {
      for (const incomeStability of INCOME_STABILITY) {
        for (const guarantor of GUARANTOR_BACKING) {
          for (const rentalHistory of RENTAL_HISTORY) {
            for (const employmentMonths of [0, 5, 6, 23, 24, 120]) {
              for (const monthlyIncome of [1_000_000, 1_500_000, 3_000_000, 30_000_000]) {
                const score = calculateTenantScore(
                  withInput({ incomeStability, guarantor, rentalHistory, employmentMonths, monthlyIncome }),
                );
                expect(score).toBeGreaterThanOrEqual(0);
                expect(score).toBeLessThanOrEqual(100);
                expect(Number.isInteger(score)).toBe(true);
              }
            }
          }
        }
      }
    });

    it('el mínimo alcanzable de la escala es 12 (nunca baja de 0)', () => {
      const min = calculateTenantScore({
        monthlyIncome: 1_000_000,
        targetRent: 1_000_000,
        incomeStability: 'OTHER',
        employmentMonths: 0,
        guarantor: 'NONE',
        rentalHistory: 'FIRST_TIME',
      });
      expect(min).toBe(12);
      expect(min).toBeGreaterThanOrEqual(0);
    });
  });

  describe('entradas inválidas', () => {
    it('ingresos negativos, NaN o no finitos lanzan TenantScoreError', () => {
      for (const monthlyIncome of [-1, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
        expect(() => calculateTenantScore(withInput({ monthlyIncome }))).toThrow(TenantScoreError);
      }
    });

    it('canon <= 0, negativo, NaN o no finito lanzan TenantScoreError', () => {
      for (const targetRent of [0, -1_000, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
        expect(() => calculateTenantScore(withInput({ targetRent }))).toThrow(TenantScoreError);
      }
    });

    it('antigüedad negativa, NaN o no finita lanzan TenantScoreError', () => {
      for (const employmentMonths of [-1, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
        expect(() => calculateTenantScore(withInput({ employmentMonths }))).toThrow(TenantScoreError);
      }
    });

    it('el error de dominio expone código VALIDATION_ERROR', () => {
      try {
        calculateTenantScore(withInput({ targetRent: 0 }));
        fail('debió lanzar TenantScoreError');
      } catch (error) {
        expect(error).toBeInstanceOf(TenantScoreError);
        expect((error as TenantScoreError).code).toBe('VALIDATION_ERROR');
      }
    });

    it('ningún valor válido de los enums lanza error', () => {
      for (const incomeStability of INCOME_STABILITY) {
        for (const guarantor of GUARANTOR_BACKING) {
          for (const rentalHistory of RENTAL_HISTORY) {
            expect(() =>
              calculateTenantScore(withInput({ incomeStability, guarantor, rentalHistory })),
            ).not.toThrow();
          }
        }
      }
    });
  });
});
