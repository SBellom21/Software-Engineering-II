export const PROPERTY_CONDITIONS = ['NEW_OR_REMODELED', 'GOOD', 'REGULAR'] as const;
export type PropertyCondition = (typeof PROPERTY_CONDITIONS)[number];

export const PROPERTY_LIGHTING_LEVELS = ['EXCELLENT', 'GOOD', 'BASIC'] as const;
export type LightingLevel = (typeof PROPERTY_LIGHTING_LEVELS)[number];

export const PROPERTY_SECURITY_LEVELS = ['FULL', 'PARTIAL', 'BASIC'] as const;
export type SecurityLevel = (typeof PROPERTY_SECURITY_LEVELS)[number];

export interface PropertyScoreInput {
  price: number;
  neighborhoodAvgPrice: number | null;
  comparableCount: number;
  bedrooms: number;
  bathrooms: number;
  hasLivingRoom: boolean;
  hasDiningRoom: boolean;
  hasParking: boolean;
  condition: PropertyCondition;
  lighting: LightingLevel;
  security: SecurityLevel;
}

const PRICE_BAND_POINTS = {
  high: 40,
  good: 34,
  fair: 26,
  low: 15,
  veryLow: 4,
  fallback: 26,
} as const;

const CONDITION_POINTS: Record<PropertyCondition, number> = {
  NEW_OR_REMODELED: 15,
  GOOD: 10,
  REGULAR: 5,
};

const LIGHTING_POINTS: Record<LightingLevel, number> = {
  EXCELLENT: 10,
  GOOD: 7,
  BASIC: 3,
};

const SECURITY_POINTS: Record<SecurityLevel, number> = {
  FULL: 10,
  PARTIAL: 6,
  BASIC: 3,
};

function pricePoints(price: number, neighborhoodAvgPrice: number | null, comparableCount: number): number {
  if (neighborhoodAvgPrice === null || neighborhoodAvgPrice <= 0 || comparableCount < 5) {
    return PRICE_BAND_POINTS.fallback;
  }
  const ratio = price / neighborhoodAvgPrice;
  if (ratio <= 0.85) return PRICE_BAND_POINTS.high;
  if (ratio <= 0.95) return PRICE_BAND_POINTS.good;
  if (ratio <= 1.05) return PRICE_BAND_POINTS.fair;
  if (ratio <= 1.2) return PRICE_BAND_POINTS.low;
  return PRICE_BAND_POINTS.veryLow;
}

function spacesPoints(input: PropertyScoreInput): number {
  let points = 0;
  if (input.bedrooms >= 2) points += 6;
  if (input.bathrooms >= 2) points += 5;
  if (input.hasLivingRoom) points += 4;
  if (input.hasDiningRoom) points += 4;
  if (input.hasParking) points += 6;
  return points;
}

export function calculatePropertyScore(input: PropertyScoreInput): number {
  const total =
    pricePoints(input.price, input.neighborhoodAvgPrice, input.comparableCount) +
    spacesPoints(input) +
    CONDITION_POINTS[input.condition] +
    LIGHTING_POINTS[input.lighting] +
    SECURITY_POINTS[input.security];

  return Math.max(0, Math.min(100, Math.round(total)));
}
