import { HttpStatus, Injectable } from '@nestjs/common';
import {
  CreatePropertyDto,
  DomainErrorCode,
  SearchPropertiesQueryDto,
  SwipeFeedQueryDto,
  UpdatePropertyDto,
} from '@arriendos/api-types';
import { LeaseStatus, Prisma, PropertyStatus, SurveyTarget } from '@prisma/client';
import { DomainException } from '../../common/Exceptions/domain.exception';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuthenticatedUser } from '../auth/auth.guard';
import {
  calculatePropertyScore,
  calculateVisibilityScore,
  DEFAULT_PROPERTY_WEIGHTS,
  PropertyScoringWeights,
} from '../scoring/domain/scoring.calculator';

interface ZoneMatchRow {
  id: bigint;
  locality_name: string;
  reference_avg_price: Prisma.Decimal | null;
}

interface AvgStatsRow {
  avg_price: Prisma.Decimal | null;
  total: number;
}

interface RatingSummaryRow {
  property_id: bigint;
  avg_stars: Prisma.Decimal;
  total_ratings: number;
}

@Injectable()
export class PropertiesService {
  constructor(private readonly prisma: PrismaService) {}

  async listLandlordProperties(landlordId: bigint) {
    const items = await this.prisma.property.findMany({
      where: { landlordId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      include: { photos: { orderBy: { position: 'asc' } }, rules: true, zone: true },
    });
    return { items: items.map((item) => this.toPropertyResponse(item)) };
  }

  async createProperty(landlordId: bigint, dto: CreatePropertyDto) {
    const matchedZone = await this.findBogotaZone(dto.longitude, dto.latitude, dto.zoneId);
    if (!matchedZone) {
      throw new DomainException(
        DomainErrorCode.BR_28_OUTSIDE_BOGOTA,
        'Las coordenadas del inmueble están fuera de las localidades válidas de Bogotá D.C.',
        HttpStatus.UNPROCESSABLE_ENTITY,
        'Ubicación fuera de Bogotá D.C.',
      );
    }

    const activeModel = await this.prisma.scoringModel.findFirst({
      where: { target: SurveyTarget.PROPERTY, active: true },
      orderBy: { version: 'desc' },
    });

    const zoneAvgPrice = await this.resolveComparableAvgPrice(
      matchedZone.id,
      dto.longitude,
      dto.latitude,
      matchedZone.reference_avg_price ? Number(matchedZone.reference_avg_price) : dto.price,
    );

    const weights =
      (activeModel?.weights as unknown as PropertyScoringWeights | null) ?? DEFAULT_PROPERTY_WEIGHTS;
    const priceQualityScore = calculatePropertyScore(
      dto.surveyAnswers,
      dto.price,
      zoneAvgPrice,
      weights,
    );

    const created = await this.prisma.$transaction(async (tx) => {
      const property = await tx.property.create({
        data: {
          landlordId,
          zoneId: matchedZone.id,
          type: dto.type,
          address: dto.address.trim(),
          city: 'Bogotá D.C.',
          neighborhood: dto.neighborhood.trim(),
          price: dto.price,
          bedrooms: dto.bedrooms,
          bathrooms: dto.bathrooms,
          amenities: dto.amenities,
          status: PropertyStatus.AVAILABLE,
          priceQualityScore,
        },
      });

      const pointWkt = `POINT(${dto.longitude} ${dto.latitude})`;
      await tx.$executeRaw`
        UPDATE "properties"
        SET "location" = ST_GeogFromText(${pointWkt})
        WHERE "id" = ${property.id}
      `;

      if (dto.photoStorageRefs.length > 0) {
        await tx.propertyPhoto.createMany({
          data: dto.photoStorageRefs.map((storageRef, index) => ({
            propertyId: property.id,
            storageRef,
            position: index,
          })),
        });
      }

      if (dto.rules.length > 0) {
        await tx.propertyRule.createMany({
          data: dto.rules.map((rule) => ({
            propertyId: property.id,
            ruleType: rule.ruleType,
            value: rule.value,
          })),
        });
      }

      if (activeModel) {
        await tx.surveyResponse.create({
          data: {
            target: SurveyTarget.PROPERTY,
            propertyId: property.id,
            scoringModelId: activeModel.id,
            answers: dto.surveyAnswers as unknown as Prisma.InputJsonValue,
            resultingScore: priceQualityScore,
          },
        });
      }

      return tx.property.findUniqueOrThrow({
        where: { id: property.id },
        include: { photos: { orderBy: { position: 'asc' } }, rules: true, zone: true },
      });
    });

    return this.toPropertyResponse(created);
  }

  async updateProperty(landlordId: bigint, propertyId: bigint, dto: UpdatePropertyDto) {
    const existing = await this.prisma.property.findUnique({
      where: { id: propertyId },
      include: { zone: true },
    });

    if (!existing) {
      throw new DomainException(
        DomainErrorCode.RESOURCE_NOT_FOUND,
        'El inmueble no existe.',
        HttpStatus.NOT_FOUND,
        'Inmueble no encontrado',
      );
    }

    if (existing.landlordId !== landlordId) {
      throw new DomainException(
        DomainErrorCode.AUTH_FORBIDDEN_ROLE,
        'No tienes permiso para modificar este inmueble.',
        HttpStatus.FORBIDDEN,
        'Acceso denegado',
      );
    }

    let nextZoneId = existing.zoneId;
    let nextReferencePrice = existing.zone?.referenceAvgPrice
      ? Number(existing.zone.referenceAvgPrice)
      : Number(existing.price);

    if (dto.longitude !== undefined && dto.latitude !== undefined) {
      const matchedZone = await this.findBogotaZone(dto.longitude, dto.latitude, dto.zoneId);
      if (!matchedZone) {
        throw new DomainException(
          DomainErrorCode.BR_28_OUTSIDE_BOGOTA,
          'Las coordenadas del inmueble están fuera de Bogotá D.C.',
          HttpStatus.UNPROCESSABLE_ENTITY,
          'Ubicación fuera de Bogotá D.C.',
        );
      }
      nextZoneId = matchedZone.id;
      if (matchedZone.reference_avg_price) {
        nextReferencePrice = Number(matchedZone.reference_avg_price);
      }
    }

    let nextScore = existing.priceQualityScore;
    if (dto.surveyAnswers && nextZoneId) {
      const lng = dto.longitude ?? -74.072;
      const lat = dto.latitude ?? 4.65;
      const zoneAvg = await this.resolveComparableAvgPrice(
        nextZoneId,
        lng,
        lat,
        nextReferencePrice,
      );
      const activeModel = await this.prisma.scoringModel.findFirst({
        where: { target: SurveyTarget.PROPERTY, active: true },
        orderBy: { version: 'desc' },
      });
      const weights =
        (activeModel?.weights as unknown as PropertyScoringWeights | null) ??
        DEFAULT_PROPERTY_WEIGHTS;
      nextScore = calculatePropertyScore(
        dto.surveyAnswers,
        dto.price ?? Number(existing.price),
        zoneAvg,
        weights,
      );
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.property.update({
        where: { id: propertyId },
        data: {
          ...(nextZoneId !== undefined ? { zoneId: nextZoneId } : {}),
          ...(dto.address !== undefined ? { address: dto.address.trim() } : {}),
          ...(dto.neighborhood !== undefined ? { neighborhood: dto.neighborhood.trim() } : {}),
          ...(dto.price !== undefined ? { price: dto.price } : {}),
          ...(dto.bedrooms !== undefined ? { bedrooms: dto.bedrooms } : {}),
          ...(dto.bathrooms !== undefined ? { bathrooms: dto.bathrooms } : {}),
          ...(dto.amenities !== undefined ? { amenities: dto.amenities } : {}),
          ...(nextScore !== null ? { priceQualityScore: nextScore } : {}),
        },
      });

      if (dto.longitude !== undefined && dto.latitude !== undefined) {
        const pointWkt = `POINT(${dto.longitude} ${dto.latitude})`;
        await tx.$executeRaw`
          UPDATE "properties"
          SET "location" = ST_GeogFromText(${pointWkt})
          WHERE "id" = ${propertyId}
        `;
      }

      if (dto.photoStorageRefs !== undefined) {
        await tx.propertyPhoto.deleteMany({ where: { propertyId } });
        if (dto.photoStorageRefs.length > 0) {
          await tx.propertyPhoto.createMany({
            data: dto.photoStorageRefs.map((storageRef, index) => ({
              propertyId,
              storageRef,
              position: index,
            })),
          });
        }
      }

      if (dto.rules !== undefined) {
        await tx.propertyRule.deleteMany({ where: { propertyId } });
        if (dto.rules.length > 0) {
          await tx.propertyRule.createMany({
            data: dto.rules.map((rule) => ({
              propertyId,
              ruleType: rule.ruleType,
              value: rule.value,
            })),
          });
        }
      }

      return tx.property.findUniqueOrThrow({
        where: { id: propertyId },
        include: { photos: { orderBy: { position: 'asc' } }, rules: true, zone: true },
      });
    });

    return this.toPropertyResponse(updated);
  }

  async deactivateProperty(landlordId: bigint, propertyId: bigint) {
    const existing = await this.prisma.property.findUnique({ where: { id: propertyId } });
    if (!existing) {
      throw new DomainException(
        DomainErrorCode.RESOURCE_NOT_FOUND,
        'El inmueble no existe.',
        HttpStatus.NOT_FOUND,
        'Inmueble no encontrado',
      );
    }

    if (existing.landlordId !== landlordId) {
      throw new DomainException(
        DomainErrorCode.AUTH_FORBIDDEN_ROLE,
        'No tienes permiso para desactivar este inmueble.',
        HttpStatus.FORBIDDEN,
        'Acceso denegado',
      );
    }

    const activeLease = await this.prisma.lease.findFirst({
      where: { propertyId, status: LeaseStatus.ACTIVE },
      select: { id: true },
    });
    if (activeLease) {
      throw new DomainException(
        DomainErrorCode.VALIDATION_ERROR,
        'No puedes desactivar un inmueble con un arriendo ACTIVE.',
        HttpStatus.CONFLICT,
        'Arriendo activo existente',
      );
    }

    const updated = await this.prisma.property.update({
      where: { id: propertyId },
      data: { status: PropertyStatus.DEACTIVATED },
      include: { photos: { orderBy: { position: 'asc' } }, rules: true, zone: true },
    });
    return this.toPropertyResponse(updated);
  }

  async searchProperties(currentUser: AuthenticatedUser, query: SearchPropertiesQueryDto) {
    const cursorId = query.cursor ? BigInt(query.cursor) : undefined;
    const where: Prisma.PropertyWhereInput = {
      status: PropertyStatus.AVAILABLE,
      landlord: {
        status: 'ACTIVE',
        anonymizedAt: null,
        // BR-33: excluir inmuebles propios por email o googleId
        NOT: {
          OR: [
            { email: { equals: currentUser.email, mode: 'insensitive' } },
            ...(currentUser.googleId ? [{ googleId: currentUser.googleId }] : []),
          ],
        },
      },
      ...(query.zoneId ? { zoneId: BigInt(query.zoneId) } : {}),
      ...(query.type ? { type: query.type } : {}),
      ...(query.bedrooms !== undefined ? { bedrooms: { gte: query.bedrooms } } : {}),
      ...(query.bathrooms !== undefined ? { bathrooms: { gte: query.bathrooms } } : {}),
      ...(query.amenities?.length ? { amenities: { hasEvery: query.amenities } } : {}),
      ...(query.minPrice !== undefined || query.maxPrice !== undefined
        ? {
            price: {
              ...(query.minPrice !== undefined ? { gte: query.minPrice } : {}),
              ...(query.maxPrice !== undefined ? { lte: query.maxPrice } : {}),
            },
          }
        : {}),
      ...(cursorId ? { id: { lt: cursorId } } : {}),
    };

    const [items, weights] = await Promise.all([
      this.prisma.property.findMany({
        where,
        take: query.limit + 1,
        orderBy: [{ priceQualityScore: 'desc' }, { id: 'desc' }],
        include: { photos: { orderBy: { position: 'asc' } }, rules: true, zone: true },
      }),
      this.prisma.rankingWeight.findFirst({ where: { active: true } }),
    ]);

    const hasMore = items.length > query.limit;
    const pageItems = hasMore ? items.slice(0, query.limit) : items;
    const ids = pageItems.map((p) => p.id);

    const ratingMap = new Map<string, number>();
    if (ids.length > 0) {
      const rows = await this.prisma.$queryRaw<RatingSummaryRow[]>`
        SELECT "property_id", "avg_stars"
        FROM "property_rating_summary"
        WHERE "property_id" = ANY(${ids}::bigint[])
      `;
      for (const row of rows) {
        ratingMap.set(row.property_id.toString(), Number(row.avg_stars));
      }
    }

    const ranking = {
      scoreWeight: weights ? Number(weights.scoreWeight) : 1,
      verifiedBonus: weights ? Number(weights.verifiedBonus) : 15,
      starsWeight: weights ? Number(weights.starsWeight) : 2,
    };

    const mapped = pageItems
      .map((item) => {
        const avgStars = ratingMap.get(item.id.toString()) ?? 5;
        const visibilityScore = calculateVisibilityScore({
          baseScore: item.priceQualityScore ?? 0,
          verified: item.verified,
          avgStars,
          weights: ranking,
        });
        return {
          ...this.toPropertyResponse(item),
          avgStars,
          visibilityScore,
        };
      })
      .sort((a, b) => b.visibilityScore - a.visibilityScore);

    const nextCursor = hasMore ? pageItems[pageItems.length - 1]!.id.toString() : null;
    return { items: mapped, nextCursor };
  }

  async swipeFeed(currentUser: AuthenticatedUser, query: SwipeFeedQueryDto) {
    const seenLogs = await this.prisma.interactionLog.findMany({
      where: {
        userId: currentUser.id,
        action: { in: ['LIKE', 'PASS'] },
        propertyId: { not: null },
      },
      select: { propertyId: true },
    });
    const seenIds = seenLogs
      .map((l) => l.propertyId)
      .filter((id): id is bigint => id !== null);

    const cursorId = query.cursor ? BigInt(query.cursor) : undefined;
    const [items, weights] = await Promise.all([
      this.prisma.property.findMany({
        where: {
          status: PropertyStatus.AVAILABLE,
          ...(seenIds.length > 0 ? { id: { notIn: seenIds } } : {}),
          ...(cursorId ? { id: { lt: cursorId } } : {}),
          landlord: {
            status: 'ACTIVE',
            anonymizedAt: null,
            NOT: {
              OR: [
                { email: { equals: currentUser.email, mode: 'insensitive' } },
                ...(currentUser.googleId ? [{ googleId: currentUser.googleId }] : []),
              ],
            },
          },
        },
        take: query.limit + 1,
        orderBy: { id: 'desc' },
        include: { photos: { orderBy: { position: 'asc' } }, rules: true, zone: true },
      }),
      this.prisma.rankingWeight.findFirst({ where: { active: true } }),
    ]);

    const hasMore = items.length > query.limit;
    const pageItems = hasMore ? items.slice(0, query.limit) : items;
    const ids = pageItems.map((p) => p.id);

    const ratingMap = new Map<string, number>();
    if (ids.length > 0) {
      const rows = await this.prisma.$queryRaw<RatingSummaryRow[]>`
        SELECT "property_id", "avg_stars"
        FROM "property_rating_summary"
        WHERE "property_id" = ANY(${ids}::bigint[])
      `;
      for (const row of rows) {
        ratingMap.set(row.property_id.toString(), Number(row.avg_stars));
      }
    }

    const ranking = {
      scoreWeight: weights ? Number(weights.scoreWeight) : 1,
      verifiedBonus: weights ? Number(weights.verifiedBonus) : 15,
      starsWeight: weights ? Number(weights.starsWeight) : 2,
    };

    const mapped = pageItems.map((item) => {
      const avgStars = ratingMap.get(item.id.toString()) ?? 5;
      const visibilityScore = calculateVisibilityScore({
        baseScore: item.priceQualityScore ?? 0,
        verified: item.verified,
        avgStars,
        weights: ranking,
      });
      return {
        ...this.toPropertyResponse(item),
        avgStars,
        visibilityScore,
      };
    });

    const nextCursor = hasMore ? pageItems[pageItems.length - 1]!.id.toString() : null;
    return { items: mapped, nextCursor };
  }

  private async findBogotaZone(
    lng: number,
    lat: number,
    preferredZoneId?: number,
  ): Promise<ZoneMatchRow | null> {
    const pointWkt = `POINT(${lng} ${lat})`;
    if (preferredZoneId) {
      const preferred = await this.prisma.$queryRaw<ZoneMatchRow[]>`
        SELECT "id", "locality_name", "reference_avg_price"
        FROM "bogota_zones"
        WHERE "id" = ${BigInt(preferredZoneId)}
          AND "geom" IS NOT NULL
          AND ST_Contains("geom"::geometry, ST_SetSRID(ST_GeomFromText(${pointWkt}), 4326))
        LIMIT 1
      `;
      if (preferred.length > 0) return preferred[0]!;
    }

    const rows = await this.prisma.$queryRaw<ZoneMatchRow[]>`
      SELECT "id", "locality_name", "reference_avg_price"
      FROM "bogota_zones"
      WHERE "geom" IS NOT NULL
        AND ST_Contains("geom"::geometry, ST_SetSRID(ST_GeomFromText(${pointWkt}), 4326))
      LIMIT 1
    `;
    return rows[0] ?? null;
  }

  private async resolveComparableAvgPrice(
    zoneId: bigint,
    lng: number,
    lat: number,
    fallbackZoneRef: number,
  ): Promise<number> {
    const zoneStats = await this.prisma.$queryRaw<AvgStatsRow[]>`
      SELECT AVG("price") AS "avg_price", COUNT(*)::int AS "total"
      FROM "properties"
      WHERE "zone_id" = ${zoneId}
        AND "status" IN ('AVAILABLE', 'OCCUPIED')
    `;
    if ((zoneStats[0]?.total ?? 0) >= 5 && zoneStats[0]?.avg_price) {
      return Number(zoneStats[0].avg_price);
    }

    const pointWkt = `POINT(${lng} ${lat})`;
    const radialStats = await this.prisma.$queryRaw<AvgStatsRow[]>`
      SELECT AVG("price") AS "avg_price", COUNT(*)::int AS "total"
      FROM "properties"
      WHERE "location" IS NOT NULL
        AND "status" IN ('AVAILABLE', 'OCCUPIED')
        AND ST_DWithin("location", ST_GeogFromText(${pointWkt}), 1500)
    `;
    if ((radialStats[0]?.total ?? 0) >= 5 && radialStats[0]?.avg_price) {
      return Number(radialStats[0].avg_price);
    }

    return fallbackZoneRef;
  }

  private toPropertyResponse(property: {
    id: bigint;
    landlordId: bigint;
    zoneId: bigint | null;
    type: string;
    address: string;
    city: string;
    neighborhood: string;
    price: Prisma.Decimal;
    bedrooms: number;
    bathrooms: number;
    amenities: string[];
    status: string;
    priceQualityScore: number | null;
    verified: boolean;
    createdAt: Date;
    photos: { id: bigint; storageRef: string; position: number }[];
    rules: { id: bigint; ruleType: string; value: string }[];
    zone: { id: bigint; code: string; localityName: string } | null;
  }) {
    return {
      id: property.id.toString(),
      landlordId: property.landlordId.toString(),
      zoneId: property.zoneId ? property.zoneId.toString() : null,
      zone: property.zone
        ? {
            id: property.zone.id.toString(),
            code: property.zone.code,
            localityName: property.zone.localityName,
          }
        : null,
      type: property.type,
      address: property.address,
      city: property.city,
      neighborhood: property.neighborhood,
      price: Number(property.price),
      bedrooms: property.bedrooms,
      bathrooms: property.bathrooms,
      amenities: property.amenities,
      status: property.status,
      priceQualityScore: property.priceQualityScore,
      verified: property.verified,
      createdAt: property.createdAt.toISOString(),
      photos: property.photos.map((photo) => {
        const base = (
          process.env.S3_PHOTOS_PUBLIC_URL ?? 'http://localhost:9000/arriendos-photos-cdn'
        ).replace(/\/$/, '');
        return {
          id: photo.id.toString(),
          storageRef: photo.storageRef,
          publicUrl: `${base}/${photo.storageRef}`,
          position: photo.position,
        };
      }),
      rules: property.rules.map((rule) => ({
        id: rule.id.toString(),
        ruleType: rule.ruleType,
        value: rule.value,
      })),
    };
  }
}
