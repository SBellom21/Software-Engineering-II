import { PropertySurveyAnswers, TenantSurveyAnswers } from '@arriendos/api-types';

export interface VisibilityScoreInput {
  baseScore: number;
  verified: boolean;
  avgStars: number;
  weights: {
    scoreWeight: number;
    verifiedBonus: number;
    starsWeight: number;
  };
}

export interface TenantScoringWeights {
  incomeToRentRatio: Record<TenantSurveyAnswers['incomeToRentRatio'], number>;
  employmentStability: Record<TenantSurveyAnswers['employmentStability'], number>;
  employmentTenure: Record<TenantSurveyAnswers['employmentTenure'], number>;
  guarantorSupport: Record<TenantSurveyAnswers['guarantorSupport'], number>;
  rentalHistory: Record<TenantSurveyAnswers['rentalHistory'], number>;
}

export interface PropertyScoringWeights {
  zonePriceRatio: {
    LE_85: number;
    LE_95: number;
    LE_105: number;
    LE_120: number;
    GT_120: number;
  };
  spaces: {
    bedroomsGe2: number;
    bathroomsGe2: number;
    hasLivingRoom: number;
    hasDiningRoom: number;
    hasParking: number;
  };
  physicalCondition: Record<PropertySurveyAnswers['physicalCondition'], number>;
  lightingAndFinishes: Record<PropertySurveyAnswers['lightingAndFinishes'], number>;
  securityAndTransport: Record<PropertySurveyAnswers['securityAndTransport'], number>;
}

export const DEFAULT_TENANT_WEIGHTS: TenantScoringWeights = {
  incomeToRentRatio: { GE_3X: 40, BETWEEN_2_AND_3X: 28, BETWEEN_1_5_AND_2X: 15, LT_1_5X: 0 },
  employmentStability: { INDEFINITE_OR_PENSION: 25, FIXED_TERM_GE_1Y: 18, INDEPENDENT_WITH_HISTORY: 15, OTHER: 5 },
  employmentTenure: { GE_2Y: 15, BETWEEN_6M_AND_2Y: 10, LT_6M: 4 },
  guarantorSupport: { REAL_ESTATE_OR_POLICY: 10, INCOME_GUARANTOR: 6, NONE: 0 },
  rentalHistory: { GE_2_REFS: 10, ONE_REF: 6, FIRST_RENTAL: 3 },
};

export const DEFAULT_PROPERTY_WEIGHTS: PropertyScoringWeights = {
  zonePriceRatio: { LE_85: 40, LE_95: 34, LE_105: 26, LE_120: 15, GT_120: 4 },
  spaces: { bedroomsGe2: 6, bathroomsGe2: 5, hasLivingRoom: 4, hasDiningRoom: 4, hasParking: 6 },
  physicalCondition: { NEW_OR_REMODELED_LT_5Y: 15, GOOD_5_TO_15Y: 10, REGULAR_GT_15Y: 5 },
  lightingAndFinishes: { EXCELLENT: 10, GOOD: 7, BASIC: 3 },
  securityAndTransport: { GUARD_24H_AND_TRANSIT: 10, PARTIAL_GUARD: 6, BASIC: 3 },
};

export function clampScore(value: number): number {
  if (Number.isNaN(value) || !Number.isFinite(value)) {
    return 0;
  }
  return Math.max(0, Math.min(100, Math.round(value)));
}

export function calculateTenantScore(
  answers: TenantSurveyAnswers,
  weights: TenantScoringWeights = DEFAULT_TENANT_WEIGHTS,
): number {
  const total =
    weights.incomeToRentRatio[answers.incomeToRentRatio] +
    weights.employmentStability[answers.employmentStability] +
    weights.employmentTenure[answers.employmentTenure] +
    weights.guarantorSupport[answers.guarantorSupport] +
    weights.rentalHistory[answers.rentalHistory];
  return clampScore(total);
}

export function calculatePropertyScore(
  answers: PropertySurveyAnswers,
  price: number,
  zoneAvgPrice: number,
  weights: PropertyScoringWeights = DEFAULT_PROPERTY_WEIGHTS,
): number {
  let zonePoints = weights.zonePriceRatio.LE_105;
  if (zoneAvgPrice > 0 && price > 0) {
    const ratio = price / zoneAvgPrice;
    if (ratio <= 0.85) zonePoints = weights.zonePriceRatio.LE_85;
    else if (ratio <= 0.95) zonePoints = weights.zonePriceRatio.LE_95;
    else if (ratio <= 1.05) zonePoints = weights.zonePriceRatio.LE_105;
    else if (ratio <= 1.2) zonePoints = weights.zonePriceRatio.LE_120;
    else zonePoints = weights.zonePriceRatio.GT_120;
  }

  const spacesPoints =
    (answers.bedrooms >= 2 ? weights.spaces.bedroomsGe2 : 0) +
    (answers.bathrooms >= 2 ? weights.spaces.bathroomsGe2 : 0) +
    (answers.hasLivingRoom ? weights.spaces.hasLivingRoom : 0) +
    (answers.hasDiningRoom ? weights.spaces.hasDiningRoom : 0) +
    (answers.hasParking ? weights.spaces.hasParking : 0);

  const total =
    zonePoints +
    spacesPoints +
    weights.physicalCondition[answers.physicalCondition] +
    weights.lightingAndFinishes[answers.lightingAndFinishes] +
    weights.securityAndTransport[answers.securityAndTransport];

  return clampScore(total);
}

export function calculateVisibilityScore(input: VisibilityScoreInput): number {
  const clampedBase = clampScore(input.baseScore);
  const verifiedFactor = input.verified ? 1 : 0;
  const stars = Math.max(1, Math.min(5, input.avgStars));

  return Number(
    (
      clampedBase * input.weights.scoreWeight +
      verifiedFactor * input.weights.verifiedBonus +
      stars * input.weights.starsWeight
    ).toFixed(4),
  );
}