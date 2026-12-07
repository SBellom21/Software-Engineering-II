// API pública del módulo scoring: lo mínimo que otros módulos pueden usar.
export { calculateVisibilityScore } from './domain/scoring.calculator';
export type { VisibilityScoreInput } from './domain/scoring.calculator';
export {
  PROPERTY_CONDITIONS,
  PROPERTY_LIGHTING_LEVELS,
  PROPERTY_SECURITY_LEVELS,
  calculatePropertyScore,
} from './domain/property.score';
export type {
  LightingLevel,
  PropertyCondition,
  PropertyScoreInput,
  SecurityLevel,
} from './domain/property.score';
export {
  GUARANTOR_BACKING,
  INCOME_STABILITY,
  RENTAL_HISTORY,
  TenantScoreError,
  calculateTenantScore,
} from './domain/tenant.score';
export type {
  GuarantorBacking,
  IncomeStability,
  RentalHistory,
  TenantScoreInput,
} from './domain/tenant.score';
