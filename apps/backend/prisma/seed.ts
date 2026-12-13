
import { PrismaClient, SurveyTarget, UserRole, AccountStatus } from '@prisma/client';

const prisma = new PrismaClient();

interface LocalitySeed {
  code: string;
  localityName: string;
  centroidLng: number;
  centroidLat: number;
  minLng: number;
  minLat: number;
  maxLng: number;
  maxLat: number;
  referenceAvgPrice: number;
}

const BOGOTA_LOCALITIES: LocalitySeed[] = [
  { code: 'LOC-01', localityName: 'Usaquén', centroidLng: -74.030, centroidLat: 4.742, minLng: -74.055, minLat: 4.680, maxLng: -74.000, maxLat: 4.835, referenceAvgPrice: 2800000 },
  { code: 'LOC-02', localityName: 'Chapinero', centroidLng: -74.055, centroidLat: 4.648, minLng: -74.075, minLat: 4.615, maxLng: -74.010, maxLat: 4.680, referenceAvgPrice: 3200000 },
  { code: 'LOC-03', localityName: 'Santa Fe', centroidLng: -74.065, centroidLat: 4.602, minLng: -74.085, minLat: 4.580, maxLng: -74.010, maxLat: 4.615, referenceAvgPrice: 1850000 },
  { code: 'LOC-04', localityName: 'San Cristóbal', centroidLng: -74.082, centroidLat: 4.558, minLng: -74.110, minLat: 4.520, maxLng: -74.030, maxLat: 4.580, referenceAvgPrice: 1150000 },
  { code: 'LOC-05', localityName: 'Usme', centroidLng: -74.125, centroidLat: 4.475, minLng: -74.180, minLat: 4.350, maxLng: -74.070, maxLat: 4.520, referenceAvgPrice: 950000 },
  { code: 'LOC-06', localityName: 'Tunjuelito', centroidLng: -74.132, centroidLat: 4.572, minLng: -74.155, minLat: 4.550, maxLng: -74.110, maxLat: 4.595, referenceAvgPrice: 1200000 },
  { code: 'LOC-07', localityName: 'Bosa', centroidLng: -74.190, centroidLat: 4.615, minLng: -74.225, minLat: 4.590, maxLng: -74.160, maxLat: 4.640, referenceAvgPrice: 1050000 },
  { code: 'LOC-08', localityName: 'Kennedy', centroidLng: -74.152, centroidLat: 4.628, minLng: -74.185, minLat: 4.600, maxLng: -74.120, maxLat: 4.660, referenceAvgPrice: 1450000 },
  { code: 'LOC-09', localityName: 'Fontibón', centroidLng: -74.145, centroidLat: 4.678, minLng: -74.175, minLat: 4.655, maxLng: -74.105, maxLat: 4.710, referenceAvgPrice: 1750000 },
  { code: 'LOC-10', localityName: 'Engativá', centroidLng: -74.115, centroidLat: 4.705, minLng: -74.150, minLat: 4.675, maxLng: -74.080, maxLat: 4.735, referenceAvgPrice: 1650000 },
  { code: 'LOC-11', localityName: 'Suba', centroidLng: -74.085, centroidLat: 4.750, minLng: -74.140, minLat: 4.715, maxLng: -74.045, maxLat: 4.825, referenceAvgPrice: 2100000 },
  { code: 'LOC-12', localityName: 'Barrios Unidos', centroidLng: -74.072, centroidLat: 4.670, minLng: -74.090, minLat: 4.650, maxLng: -74.055, maxLat: 4.690, referenceAvgPrice: 2150000 },
  { code: 'LOC-13', localityName: 'Teusaquillo', centroidLng: -74.078, centroidLat: 4.640, minLng: -74.100, minLat: 4.618, maxLng: -74.060, maxLat: 4.655, referenceAvgPrice: 2450000 },
  { code: 'LOC-14', localityName: 'Los Mártires', centroidLng: -74.088, centroidLat: 4.606, minLng: -74.105, minLat: 4.595, maxLng: -74.075, maxLat: 4.618, referenceAvgPrice: 1400000 },
  { code: 'LOC-15', localityName: 'Antonio Nariño', centroidLng: -74.102, centroidLat: 4.588, minLng: -74.120, minLat: 4.575, maxLng: -74.085, maxLat: 4.600, referenceAvgPrice: 1450000 },
  { code: 'LOC-16', localityName: 'Puente Aranda', centroidLng: -74.112, centroidLat: 4.615, minLng: -74.135, minLat: 4.595, maxLng: -74.095, maxLat: 4.640, referenceAvgPrice: 1600000 },
  { code: 'LOC-17', localityName: 'La Candelaria', centroidLng: -74.072, centroidLat: 4.596, minLng: -74.080, minLat: 4.588, maxLng: -74.062, maxLat: 4.604, referenceAvgPrice: 1700000 },
  { code: 'LOC-18', localityName: 'Rafael Uribe Uribe', centroidLng: -74.112, centroidLat: 4.565, minLng: -74.135, minLat: 4.540, maxLng: -74.090, maxLat: 4.585, referenceAvgPrice: 1200000 },
  { code: 'LOC-19', localityName: 'Ciudad Bolívar', centroidLng: -74.160, centroidLat: 4.540, minLng: -74.210, minLat: 4.440, maxLng: -74.130, maxLat: 4.585, referenceAvgPrice: 950000 },
  { code: 'LOC-20', localityName: 'Sumapaz', centroidLng: -74.250, centroidLat: 4.100, minLng: -74.450, minLat: 3.730, maxLng: -74.050, maxLat: 4.350, referenceAvgPrice: 900000 },
];

async function main(): Promise<void> {
  // 1. Usuario técnico de sistema (BLOCKED, sin contraseña) para FK updated_by
  let systemUser = await prisma.user.findFirst({
    where: { email: 'system-seed@arriendosbogota.internal', role: UserRole.ADMIN },
  });

  if (!systemUser) {
    systemUser = await prisma.user.create({
      data: {
        email: 'system-seed@arriendosbogota.internal',
        fullName: 'System Seed',
        role: UserRole.ADMIN,
        status: AccountStatus.BLOCKED,
        verified: false,
      },
    });
  }

  // 2. Localidades oficiales de Bogotá D.C. en bogota_zones (PostGIS SRID 4326)
  for (const loc of BOGOTA_LOCALITIES) {
    const polygonWkt = `MULTIPOLYGON(((${loc.minLng} ${loc.minLat}, ${loc.maxLng} ${loc.minLat}, ${loc.maxLng} ${loc.maxLat}, ${loc.minLng} ${loc.maxLat}, ${loc.minLng} ${loc.minLat})))`;
    const centroidWkt = `POINT(${loc.centroidLng} ${loc.centroidLat})`;


    await prisma.$executeRaw`
      INSERT INTO "bogota_zones" ("code", "locality_name", "upz_name", "neighborhood_name", "geom", "centroid", "reference_avg_price")
      VALUES (
        ${loc.code},
        ${loc.localityName},
        NULL,
        ${loc.localityName},
        ST_GeogFromText(${polygonWkt}),
        ST_GeogFromText(${centroidWkt}),
        ${loc.referenceAvgPrice}
      )
      ON CONFLICT ("code") DO NOTHING;
    `;
  }

  // 3. Pesos iniciales de Ranking v1 (score=1.00, verified=15.00, stars=2.00)
  const existingWeights = await prisma.rankingWeight.findFirst({ where: { active: true } });
  if (!existingWeights) {
    await prisma.rankingWeight.create({
      data: {
        scoreWeight: 1.0,
        verifiedBonus: 15.0,
        starsWeight: 2.0,
        active: true,
        updatedBy: systemUser.id,
      },
    });
  }

  // 4. Modelos de Scoring v1 (TENANT y PROPERTY)
  const existingTenantModel = await prisma.scoringModel.findFirst({
    where: { target: SurveyTarget.TENANT, active: true },
  });
  if (!existingTenantModel) {
    await prisma.scoringModel.create({
      data: {
        target: SurveyTarget.TENANT,
        version: 1,
        active: true,
        updatedBy: systemUser.id,
        weights: {
          incomeToRentRatio: { GE_3X: 40, BETWEEN_2_AND_3X: 28, BETWEEN_1_5_AND_2X: 15, LT_1_5X: 0 },
          employmentStability: { INDEFINITE_OR_PENSION: 25, FIXED_TERM_GE_1Y: 18, INDEPENDENT_WITH_HISTORY: 15, OTHER: 5 },
          employmentTenure: { GE_2Y: 15, BETWEEN_6M_AND_2Y: 10, LT_6M: 4 },
          guarantorSupport: { REAL_ESTATE_OR_POLICY: 10, INCOME_GUARANTOR: 6, NONE: 0 },
          rentalHistory: { GE_2_REFS: 10, ONE_REF: 6, FIRST_RENTAL: 3 },
        },
      },
    });
  }
  const existingPropertyModel = await prisma.scoringModel.findFirst({
    where: { target: SurveyTarget.PROPERTY, active: true },
  });
  if (!existingPropertyModel) {
    await prisma.scoringModel.create({
      data: {
        target: SurveyTarget.PROPERTY,
        version: 1,
        active: true,
        updatedBy: systemUser.id,
        weights: {
          zonePriceRatio: { LE_85: 40, LE_95: 34, LE_105: 26, LE_120: 15, GT_120: 4 },
          spaces: { bedroomsGe2: 6, bathroomsGe2: 5, hasLivingRoom: 4, hasDiningRoom: 4, hasParking: 6 },
          physicalCondition: { NEW_OR_REMODELED_LT_5Y: 15, GOOD_5_TO_15Y: 10, REGULAR_GT_15Y: 5 },
          lightingAndFinishes: { EXCELLENT: 10, GOOD: 7, BASIC: 3 },
          securityAndTransport: { GUARD_24H_AND_TRANSIT: 10, PARTIAL_GUARD: 6, BASIC: 3 },
        },
      },
    });
  }
}


main()
  .catch((error: unknown) => {
    console.error('Error ejecutando seed:', error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });