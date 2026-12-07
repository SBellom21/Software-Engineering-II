import { DomainErrorCode } from '@arriendos/api-types';

/** Error de dominio puro: el servicio lo traduce a problem+json (RFC 9457). */
export class TenantScoreError extends Error {
  constructor(
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'TenantScoreError';
  }
}

/**
 * Estabilidad de ingresos (25 pts). Un contrato a término fijo de menos de
 * un año o un independiente sin historial elige OTHER (BR-19 / RFC-04).
 */
export const INCOME_STABILITY = [
  'INDEFINITE_CONTRACT',
  'PENSION',
  'FIXED_TERM_1Y_PLUS',
  'SELF_EMPLOYED_WITH_HISTORY',
  'OTHER',
] as const;
export type IncomeStability = (typeof INCOME_STABILITY)[number];

/** Respaldo del canon (10 pts). */
export const GUARANTOR_BACKING = ['PROPERTY_OR_POLICY', 'INCOME', 'NONE'] as const;
export type GuarantorBacking = (typeof GUARANTOR_BACKING)[number];

/** Historial de arriendos (10 pts). */
export const RENTAL_HISTORY = ['FIRST_TIME', 'ONE_VERIFIED', 'TWO_OR_MORE_VERIFIED'] as const;
export type RentalHistory = (typeof RENTAL_HISTORY)[number];

export interface TenantScoreInput {
  /** Ingresos mensuales del inquilino (> 0, finito). */
  monthlyIncome: number;
  /** Canon mensual objetivo (> 0, finito). */
  targetRent: number;
  incomeStability: IncomeStability;
  /** Meses en el empleo actual (>= 0, finito). */
  employmentMonths: number;
  guarantor: GuarantorBacking;
  rentalHistory: RentalHistory;
}

const INCOME_RATIO_POINTS = { top: 40, high: 28, mid: 15, low: 0 } as const;

const STABILITY_POINTS: Record<IncomeStability, number> = {
  INDEFINITE_CONTRACT: 25,
  PENSION: 25,
  FIXED_TERM_1Y_PLUS: 18,
  SELF_EMPLOYED_WITH_HISTORY: 15,
  OTHER: 5,
};

const GUARANTOR_POINTS: Record<GuarantorBacking, number> = {
  PROPERTY_OR_POLICY: 10,
  INCOME: 6,
  NONE: 0,
};

const RENTAL_HISTORY_POINTS: Record<RentalHistory, number> = {
  FIRST_TIME: 3,
  ONE_VERIFIED: 6,
  TWO_OR_MORE_VERIFIED: 10,
};

function requirePositiveFinite(value: number, field: string): void {
  if (!Number.isFinite(value) || value <= 0) {
    throw new TenantScoreError(
      DomainErrorCode.VALIDATION_ERROR,
      `${field} debe ser un número finito mayor que cero.`,
    );
  }
}

function requireNonNegativeFinite(value: number, field: string): void {
  if (!Number.isFinite(value) || value < 0) {
    throw new TenantScoreError(
      DomainErrorCode.VALIDATION_ERROR,
      `${field} debe ser un número finito mayor o igual que cero.`,
    );
  }
}

function incomePoints(monthlyIncome: number, targetRent: number): number {
  requirePositiveFinite(monthlyIncome, 'Los ingresos mensuales');
  requirePositiveFinite(targetRent, 'El canon objetivo');

  const ratio = monthlyIncome / targetRent;
  if (ratio >= 3) return INCOME_RATIO_POINTS.top;
  if (ratio >= 2) return INCOME_RATIO_POINTS.high;
  if (ratio >= 1.5) return INCOME_RATIO_POINTS.mid;
  return INCOME_RATIO_POINTS.low;
}

function employmentPoints(employmentMonths: number): number {
  requireNonNegativeFinite(employmentMonths, 'La antigüedad laboral');
  if (employmentMonths >= 24) return 15;
  if (employmentMonths >= 6) return 10;
  return 4;
}

/**
 * Puntaje del inquilino (0–100) para BR-19: 40 ingresos/canon + 25
 * estabilidad + 15 antigüedad + 10 respaldo + 10 historial de arriendos.
 * Función pura: sin Nest, Prisma ni otros módulos. Lanza TenantScoreError
 * sólo con ingresos, canon o antigüedad inválidos.
 */
export function calculateTenantScore(input: TenantScoreInput): number {
  const total =
    incomePoints(input.monthlyIncome, input.targetRent) +
    STABILITY_POINTS[input.incomeStability] +
    employmentPoints(input.employmentMonths) +
    GUARANTOR_POINTS[input.guarantor] +
    RENTAL_HISTORY_POINTS[input.rentalHistory];

  return Math.max(0, Math.min(100, Math.round(total)));
}
