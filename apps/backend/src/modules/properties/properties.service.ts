import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import {
  CreatePropertyDto,
  LandlordProperty,
  PropertyQuestionnaire,
  PropertyStatus,
  PropertyType,
  SwipeFeedItem,
  SwipeFeedResponse,
  UpdatePropertyDto,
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

export interface UpdatePropertyInput extends UpdatePropertyDto {
  landlordId: string;
  propertyId: string;
}

const feedInclude = {
  photos: {
    orderBy: { position: 'asc' as const },
    select: { storageRef: true, position: true },
  },
  rules: { select: { ruleType: true, value: true } },
} satisfies Prisma.PropertyInclude;

/**
 * ownerInclude = feedInclude + el cuestionario PROPERTY (SurveyResponse), en
 * la MISMA consulta (relación incluida, sin N+1). take: 1 porque hay un solo
 * SurveyResponse PROPERTY por propiedad.
 */
const ownerInclude = {
  ...feedInclude,
  surveyResponses: {
    where: { target: 'PROPERTY' as const },
    orderBy: { id: 'desc' as const },
    take: 1,
    select: { answers: true },
  },
} satisfies Prisma.PropertyInclude;

type FeedRow = Prisma.PropertyGetPayload<{ include: typeof feedInclude }>;
type PropertyRow = Prisma.PropertyGetPayload<{ include: typeof ownerInclude }>;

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
      return this.toLandlordProperty(withRelations, input.questionnaire);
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
   * PATCH (BR-08): edita la MISMA fila en una sola transacción — campos,
   * reglas (reemplazo) y cuestionario (SurveyResponse actualizado, sin
   * duplicarlo) — y recalcula priceQualityScore con calculatePropertyScore.
   * Comparables: otras AVAILABLE del barrio con LOWER(TRIM()), sin contar
   * la propia. Ajeno o inexistente → 404 uniforme; DEACTIVATED → 409.
   */
  async update(input: UpdatePropertyInput): Promise<LandlordProperty> {
    const propertyId = BigInt(input.propertyId);

    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.property.findUnique({
        where: { id: propertyId },
        include: ownerInclude,
      });
      if (!existing || existing.landlordId.toString() !== input.landlordId) {
        throw new HttpException(
          { title: 'Recurso no encontrado', detail: 'La propiedad no existe.', code: 'PROPERTY_NOT_FOUND' },
          HttpStatus.NOT_FOUND,
        );
      }
      if (existing.status === 'DEACTIVATED') {
        throw new HttpException(
          {
            title: 'Conflicto',
            detail: 'Una propiedad desactivada no se puede editar.',
            code: 'PROPERTY_DEACTIVATED',
          },
          HttpStatus.CONFLICT,
        );
      }

      const survey = await tx.surveyResponse.findFirst({
        where: { target: 'PROPERTY', propertyId },
      });
      const previous = (survey?.answers ?? {}) as Record<string, unknown>;
      const questionnaire = {
        condition: input.questionnaire?.condition ?? (previous.condition as PropertyQuestionnaire['condition'] | undefined),
        lighting: input.questionnaire?.lighting ?? (previous.lighting as PropertyQuestionnaire['lighting'] | undefined),
        security: input.questionnaire?.security ?? (previous.security as PropertyQuestionnaire['security'] | undefined),
        hasLivingRoom: input.questionnaire?.hasLivingRoom ?? (previous.hasLivingRoom as boolean | undefined),
        hasDiningRoom: input.questionnaire?.hasDiningRoom ?? (previous.hasDiningRoom as boolean | undefined),
        hasParking: input.questionnaire?.hasParking ?? (previous.hasParking as boolean | undefined),
      };
      if (
        !questionnaire.condition ||
        !questionnaire.lighting ||
        !questionnaire.security ||
        questionnaire.hasLivingRoom === undefined ||
        questionnaire.hasDiningRoom === undefined ||
        questionnaire.hasParking === undefined
      ) {
        throw new HttpException(
          {
            title: 'Cuestionario incompleto',
            detail: 'Faltan respuestas del cuestionario del inmueble.',
            code: 'BR_46_SURVEY_INCOMPLETE',
          },
          HttpStatus.BAD_REQUEST,
        );
      }

      const price = input.price ?? existing.price.toNumber();
      const bedrooms = input.bedrooms ?? existing.bedrooms;
      const bathrooms = input.bathrooms ?? existing.bathrooms;
      const neighborhood = input.neighborhood ?? existing.neighborhood;

      const comparables = await this.loadComparables(tx, neighborhood, propertyId);
      const priceQualityScore = calculatePropertyScore({
        price,
        neighborhoodAvgPrice: comparables.avgPrice,
        comparableCount: comparables.count,
        bedrooms,
        bathrooms,
        hasLivingRoom: questionnaire.hasLivingRoom,
        hasDiningRoom: questionnaire.hasDiningRoom,
        hasParking: questionnaire.hasParking,
        condition: questionnaire.condition,
        lighting: questionnaire.lighting,
        security: questionnaire.security,
      });

      const updated = await tx.property.update({
        where: { id: propertyId },
        data: {
          ...(input.type !== undefined ? { type: input.type } : {}),
          ...(input.address !== undefined ? { address: input.address } : {}),
          ...(input.neighborhood !== undefined ? { neighborhood: input.neighborhood } : {}),
          ...(input.title !== undefined ? { title: input.title } : {}),
          ...(input.price !== undefined ? { price: new Prisma.Decimal(input.price) } : {}),
          ...(input.bedrooms !== undefined ? { bedrooms: input.bedrooms } : {}),
          ...(input.bathrooms !== undefined ? { bathrooms: input.bathrooms } : {}),
          ...(input.areaM2 !== undefined ? { areaM2: input.areaM2 } : {}),
          ...(input.floor !== undefined ? { floor: input.floor } : {}),
          ...(input.amenities !== undefined ? { amenities: input.amenities } : {}),
          priceQualityScore,
        },
        include: ownerInclude,
      });

      if (input.rules !== undefined) {
        await tx.propertyRule.deleteMany({ where: { propertyId } });
        if (input.rules.length > 0) {
          await tx.propertyRule.createMany({
            data: input.rules.map((rule) => ({
              propertyId,
              ruleType: rule.ruleType,
              value: rule.value,
            })),
          });
        }
      }

      const answers = {
        ...questionnaire,
        bedrooms,
        bathrooms,
        price,
        neighborhoodAvgPrice: comparables.avgPrice,
        comparableCount: comparables.count,
      } as Prisma.InputJsonValue;

      if (survey) {
        // Sin duplicar: un solo UPDATE sobre la fila existente.
        await tx.surveyResponse.updateMany({
          where: { target: 'PROPERTY', propertyId },
          data: { answers, resultingScore: priceQualityScore },
        });
      } else {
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
        await tx.surveyResponse.create({
          data: {
            target: 'PROPERTY',
            tenantId: null,
            propertyId,
            scoringModelId: scoringModel.id,
            answers,
            resultingScore: priceQualityScore,
          },
        });
      }

      // Tras el guard de arriba las seis respuestas están completas.
      return this.toLandlordProperty(updated, {
        condition: questionnaire.condition,
        lighting: questionnaire.lighting,
        security: questionnaire.security,
        hasLivingRoom: questionnaire.hasLivingRoom,
        hasDiningRoom: questionnaire.hasDiningRoom,
        hasParking: questionnaire.hasParking,
      });
    });
  }

  /**
   * POST deactivate (BR-32), alcance B en UNA sola transacción:
   * 1) status = DEACTIVATED; 2) likes PENDING → REJECTED con decidedAt,
   *    sin notificar (BR13) y con InteractionLog(REJECT) del landlord;
   * 3) OfficialRequest ACTIVE → CLOSED (los Match no se tocan);
   * 4) Lease ACTIVO → 409 (no se desactiva).
   * Notificación: NotificationType no tiene un tipo adecuado para "solicitud
   * cerrada por desactivación" → no se notifica (sin tipos nuevos).
   * Ajeno o inexistente → 404 uniforme; ya DEACTIVATED → idempotente.
   */
  async deactivate(landlordId: string, propertyId: string): Promise<LandlordProperty> {
    const id = BigInt(propertyId);

    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.property.findUnique({ where: { id }, include: ownerInclude });
      if (!existing || existing.landlordId.toString() !== landlordId) {
        throw new HttpException(
          { title: 'Recurso no encontrado', detail: 'La propiedad no existe.', code: 'PROPERTY_NOT_FOUND' },
          HttpStatus.NOT_FOUND,
        );
      }
      if (existing.status === 'DEACTIVATED') {
        return this.toLandlordProperty(existing);
      }

      const activeLease = await tx.lease.findFirst({
        where: { propertyId: id, status: 'ACTIVE' },
      });
      if (activeLease) {
        throw new HttpException(
          {
            title: 'Conflicto',
            detail: 'La propiedad tiene un contrato ACTIVO; no se puede desactivar.',
            code: 'LEASE_ACTIVE',
          },
          HttpStatus.CONFLICT,
        );
      }

      const updated = await tx.property.update({
        where: { id },
        data: { status: 'DEACTIVATED' },
        include: ownerInclude,
      });

      const pendingLikes = await tx.like.findMany({
        where: { propertyId: id, status: 'PENDING' },
      });
      const decidedAt = new Date();
      for (const like of pendingLikes) {
        await tx.like.update({
          where: { id: like.id },
          data: { status: 'REJECTED', decidedAt },
        });
        await tx.interactionLog.create({
          data: {
            userId: BigInt(landlordId),
            propertyId: id,
            action: 'REJECT',
            result: 'REJECTED',
          },
        });
      }

      await tx.officialRequest.updateMany({
        where: { propertyId: id, status: 'ACTIVE' },
        data: { status: 'CLOSED' },
      });

      return this.toLandlordProperty(updated);
    });
  }

  /**
   * Promedio y cantidad de comparables AVAILABLE del barrio.
   * LOWER(TRIM(neighborhood)) empareja mayúsculas/espacios laterales;
   * NO normaliza acentos ni variantes de nombre (p. ej. "Bosa" vs "Bosá").
   * `excludePropertyId` (edición) evita contar la propia fila.
   */
  private async loadComparables(
    tx: Prisma.TransactionClient,
    neighborhood: string,
    excludePropertyId?: bigint,
  ): Promise<{ count: number; avgPrice: number | null }> {
    const rows = excludePropertyId
      ? await tx.$queryRaw<Array<{ count: bigint; avg_price: unknown }>>`
          SELECT COUNT(*)::bigint AS count, AVG("price") AS avg_price
          FROM "properties"
          WHERE "status" = 'AVAILABLE'
            AND LOWER(TRIM("neighborhood")) = LOWER(TRIM(${neighborhood}))
            AND "id" <> ${excludePropertyId}
        `
      : await tx.$queryRaw<Array<{ count: bigint; avg_price: unknown }>>`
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

  private toLandlordProperty(
    row: PropertyRow,
    questionnaire?: PropertyQuestionnaire | null,
  ): LandlordProperty {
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
      questionnaire:
        questionnaire !== undefined ? questionnaire : this.questionnaireFromAnswers(row),
    };
  }

  /**
   * Saca las seis respuestas del cuestionario PROPERTY de las respuestas
   * incluidas en la fila. answers JsonB también trae bedrooms/price/etc.:
   * solo se devuelven los campos del cuestionario. Si algo falta, null.
   */
  private questionnaireFromAnswers(row: PropertyRow): PropertyQuestionnaire | null {
    const answers = row.surveyResponses?.[0]?.answers;
    if (typeof answers !== 'object' || answers === null) {
      return null;
    }
    const raw = answers as Record<string, unknown>;
    const { condition, lighting, security, hasLivingRoom, hasDiningRoom, hasParking } = raw;
    if (
      typeof condition !== 'string' ||
      typeof lighting !== 'string' ||
      typeof security !== 'string' ||
      typeof hasLivingRoom !== 'boolean' ||
      typeof hasDiningRoom !== 'boolean' ||
      typeof hasParking !== 'boolean'
    ) {
      return null;
    }
    return {
      condition: condition as PropertyQuestionnaire['condition'],
      lighting: lighting as PropertyQuestionnaire['lighting'],
      security: security as PropertyQuestionnaire['security'],
      hasLivingRoom,
      hasDiningRoom,
      hasParking,
    };
  }
}
