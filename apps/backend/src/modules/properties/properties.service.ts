import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import {
  CreatePropertyDto,
  LandlordProperty,
  PropertyStatus,
  PropertyType,
  SwipeFeedItem,
  SwipeFeedResponse,
} from '@arriendos/api-types';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { calculatePropertyScore } from '../scoring';

const FEED_PAGE_SIZE = 20;
const FEED_TAKE = FEED_PAGE_SIZE + 1;
const BOGOTA_CITY = 'Bogotá D.C.';

export interface SwipeFeedInput {
  tenantId: string;
  cursor?: string;
}

export interface PublishPropertyInput extends CreatePropertyDto {
  landlordId: string;
}

const feedInclude = {
  photos: {
    orderBy: { position: 'asc' as const },
    select: { storageRef: true, position: true },
  },
  rules: { select: { ruleType: true, value: true } },
} satisfies Prisma.PropertyInclude;

type FeedRow = Prisma.PropertyGetPayload<{ include: typeof feedInclude }>;
type PropertyRow = Prisma.PropertyGetPayload<{ include: typeof feedInclude }>;

const ownerInclude = feedInclude;

@Injectable()
export class PropertiesService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Lote de 20 inmuebles para el swipe del tenant (BR-33, RNF-12).
   * Cursor estable sobre el id: orden ascendente, `id > cursor`, take 21 para
   * saber si hay más. Nunca revela likes (ni rechazados ni aceptados).
   */
  async swipeFeed(input: SwipeFeedInput): Promise<SwipeFeedResponse> {
    const tenantId = BigInt(input.tenantId);
    const cursor = input.cursor ? BigInt(input.cursor) : undefined;

    const rows = await this.prisma.property.findMany({
      where: {
        status: 'AVAILABLE',
        landlordId: { not: tenantId },
        landlord: { status: 'ACTIVE' },
        ...(cursor !== undefined ? { id: { gt: cursor } } : {}),
        likes: { none: { tenantId } },
        interactionLogs: { none: { userId: tenantId, action: { in: ['LIKE', 'PASS'] } } },
        officialRequests: { none: { tenantId, status: 'ACTIVE' } },
      },
      orderBy: { id: 'asc' },
      take: FEED_TAKE,
      include: feedInclude,
    });

    const hasMore = rows.length > FEED_PAGE_SIZE;
    const page = hasMore ? rows.slice(0, FEED_PAGE_SIZE) : rows;
    const last = page[page.length - 1];

    return {
      items: page.map((row) => this.toFeedItem(row)),
      nextCursor: hasMore && last ? last.id.toString() : null,
    };
  }

  /**
   * Publica en una sola transacción: propiedad AVAILABLE + reglas + fotos +
   * SurveyResponse (PROPERTY) + priceQualityScore. Si algo falla, rollback total.
   * Comparables: otras AVAILABLE del barrio con LOWER(TRIM(neighborhood)),
   * calculados ANTES de insertar (la nueva no cuenta).
   */
  async publish(input: PublishPropertyInput): Promise<LandlordProperty> {
    const landlordId = BigInt(input.landlordId);

    return this.prisma.$transaction(async (tx) => {
      const scoringModel = await tx.scoringModel.findFirst({
        where: { target: 'PROPERTY', active: true },
      });
      if (!scoringModel) {
        throw new HttpException(
          {
            title: 'Configuración de scoring no disponible',
            detail:
              'No hay un ScoringModel PROPERTY activo; ejecuta el seed de prisma.',
            code: 'SCORING_MODEL_MISSING',
          },
          HttpStatus.SERVICE_UNAVAILABLE,
        );
      }

      const comparables = await this.loadComparables(tx, input.neighborhood);
      const priceQualityScore = calculatePropertyScore({
        price: input.price,
        neighborhoodAvgPrice: comparables.avgPrice,
        comparableCount: comparables.count,
        bedrooms: input.bedrooms,
        bathrooms: input.bathrooms,
        hasLivingRoom: input.questionnaire.hasLivingRoom,
        hasDiningRoom: input.questionnaire.hasDiningRoom,
        hasParking: input.questionnaire.hasParking,
        condition: input.questionnaire.condition,
        lighting: input.questionnaire.lighting,
        security: input.questionnaire.security,
      });

      const property = await tx.property.create({
        data: {
          landlordId,
          type: input.type,
          address: input.address,
          city: BOGOTA_CITY,
          neighborhood: input.neighborhood,
          title: input.title ?? null,
          price: new Prisma.Decimal(input.price),
          bedrooms: input.bedrooms,
          bathrooms: input.bathrooms,
          areaM2: input.areaM2 ?? null,
          floor: input.floor ?? null,
          amenities: input.amenities ?? [],
          status: 'AVAILABLE',
          priceQualityScore,
          verified: false,
        },
        include: ownerInclude,
      });

      if (input.rules.length > 0) {
        await tx.propertyRule.createMany({
          data: input.rules.map((rule) => ({
            propertyId: property.id,
            ruleType: rule.ruleType,
            value: rule.value,
          })),
        });
      }

      if (input.photos && input.photos.length > 0) {
        await tx.propertyPhoto.createMany({
          data: input.photos.map((photo) => ({
            propertyId: property.id,
            storageRef: photo.storageRef,
            position: photo.position,
          })),
        });
      }

      await tx.surveyResponse.create({
        data: {
          target: 'PROPERTY',
          tenantId: null,
          propertyId: property.id,
          scoringModelId: scoringModel.id,
          answers: {
            ...input.questionnaire,
            bedrooms: input.bedrooms,
            bathrooms: input.bathrooms,
            price: input.price,
            neighborhoodAvgPrice: comparables.avgPrice,
            comparableCount: comparables.count,
          } as Prisma.InputJsonValue,
          resultingScore: priceQualityScore,
        },
      });

      const withRelations = await tx.property.findUniqueOrThrow({
        where: { id: property.id },
        include: ownerInclude,
      });
      return this.toLandlordProperty(withRelations);
    });
  }

  /** Solo las propiedades del arrendador autenticado. */
  async listMine(landlordId: string): Promise<LandlordProperty[]> {
    const rows = await this.prisma.property.findMany({
      where: { landlordId: BigInt(landlordId) },
      orderBy: { id: 'desc' },
      include: ownerInclude,
    });
    return rows.map((row) => this.toLandlordProperty(row));
  }

  /**
   * Promedio y cantidad de comparables AVAILABLE del barrio.
   * LOWER(TRIM(neighborhood)) empareja mayúsculas/espacios laterales;
   * NO normaliza acentos ni variantes de nombre (p. ej. "Bosa" vs "Bosá").
   */
  private async loadComparables(
    tx: Prisma.TransactionClient,
    neighborhood: string,
  ): Promise<{ count: number; avgPrice: number | null }> {
    const rows = await tx.$queryRaw<Array<{ count: bigint; avg_price: unknown }>>`
      SELECT COUNT(*)::bigint AS count, AVG("price") AS avg_price
      FROM "properties"
      WHERE "status" = 'AVAILABLE'
        AND LOWER(TRIM("neighborhood")) = LOWER(TRIM(${neighborhood}))
    `;
    const row = rows[0];
    if (!row) {
      return { count: 0, avgPrice: null };
    }
    // calculatePropertyScore aplica el fallback a 26 si count < 5 o avg inválido.
    return {
      count: Number(row.count),
      avgPrice: row.avg_price === null ? null : Number(row.avg_price),
    };
  }

  private toFeedItem(row: FeedRow): SwipeFeedItem {
    return {
      id: row.id.toString(),
      neighborhood: row.neighborhood,
      city: row.city,
      // Decimal de Prisma -> string explícito (nunca Number).
      price: row.price.toString(),
      bedrooms: row.bedrooms,
      bathrooms: row.bathrooms,
      amenities: row.amenities,
      photos: row.photos.map((photo) => ({
        storageRef: photo.storageRef,
        position: photo.position,
      })),
      rules: row.rules.map((rule) => ({
        ruleType: rule.ruleType,
        value: rule.value,
      })),
      priceQualityScore: row.priceQualityScore,
      verified: row.verified,
    };
  }

  private toLandlordProperty(row: PropertyRow): LandlordProperty {
    return {
      id: row.id.toString(),
      title: row.title,
      // Mismos literales que el enum de api-types (Prisma expone uniones de strings).
      type: row.type as PropertyType,
      address: row.address,
      city: row.city,
      neighborhood: row.neighborhood,
      price: row.price.toString(),
      bedrooms: row.bedrooms,
      bathrooms: row.bathrooms,
      areaM2: row.areaM2,
      floor: row.floor,
      amenities: row.amenities,
      status: row.status as PropertyStatus,
      priceQualityScore: row.priceQualityScore,
      verified: row.verified,
      photos: row.photos.map((photo) => ({
        storageRef: photo.storageRef,
        position: photo.position,
      })),
      rules: row.rules.map((rule) => ({
        ruleType: rule.ruleType,
        value: rule.value,
      })),
    };
  }
}
