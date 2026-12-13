import { HttpStatus, Injectable } from '@nestjs/common';
import {
  CreateOfficialRequestDto,
  DomainErrorCode,
  OfficialRequestsInboxQueryDto,
} from '@arriendos/api-types';
import { NotificationType, OfficialRequest, Prisma } from '@prisma/client';
import { DomainException } from '../../common/Exceptions/domain.exception';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuthenticatedUser } from '../auth/auth.guard';
import { NotificationsService } from '../notifications/notifications.service';
import { calculateVisibilityScore } from '../scoring/domain/scoring.calculator';

const WEIGHTS_V1 = { scoreWeight: 1, verifiedBonus: 15, starsWeight: 2 };

interface TenantRatingSummaryRow {
  tenant_id: bigint;
  avg_stars: Prisma.Decimal;
  total_ratings: number;
}

function isSameIdentity(
  a: { email: string; googleId: string | null },
  b: { email: string; googleId: string | null },
): boolean {
  return (
    a.email.toLowerCase() === b.email.toLowerCase() ||
    (Boolean(a.googleId) && a.googleId === b.googleId)
  );
}

function alreadyActiveError() {
  return new DomainException(
    DomainErrorCode.OFFICIAL_REQUEST_ALREADY_ACTIVE,
    'Ya tienes una solicitud oficial activa para este inmueble.',
    HttpStatus.CONFLICT,
    'Solicitud ya enviada',
  );
}

function toView(request: OfficialRequest) {
  return {
    id: request.id.toString(),
    tenantId: request.tenantId.toString(),
    propertyId: request.propertyId.toString(),
    origin: request.origin,
    sentBy: request.sentBy,
    status: request.status,
    rulesConfirmed: request.rulesConfirmed,
    createdAt: request.createdAt.toISOString(),
  };
}

@Injectable()
export class OfficialRequestsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) {}

  async create(tenant: AuthenticatedUser, dto: CreateOfficialRequestDto) {
    if (!dto.rulesConfirmed) {
      throw new DomainException(
        DomainErrorCode.BR_40_RULES_NOT_CONFIRMED,
        'Debes leer y confirmar las reglas del inmueble antes de enviar la solicitud oficial.',
        HttpStatus.UNPROCESSABLE_ENTITY,
        'Reglas sin confirmar',
      );
    }

    const propertyId = BigInt(dto.propertyId);
    let created: { request: OfficialRequest; landlordId: bigint; neighborhood: string };

    try {
      created = await this.prisma.$transaction(
        async (tx) => {
          const property = await tx.property.findUnique({
            where: { id: propertyId },
            include: { landlord: { select: { id: true, email: true, googleId: true } } },
          });

          if (!property) {
            throw new DomainException(
              DomainErrorCode.RESOURCE_NOT_FOUND,
              'El inmueble no existe.',
              HttpStatus.NOT_FOUND,
              'Inmueble no encontrado',
            );
          }

          if (property.status !== 'AVAILABLE') {
            throw new DomainException(
              DomainErrorCode.BR_48_PROPERTY_NOT_AVAILABLE,
              'Este inmueble ya no recibe solicitudes.',
              HttpStatus.CONFLICT,
              'Inmueble no disponible',
            );
          }

          if (isSameIdentity(tenant, property.landlord)) {
            throw new DomainException(
              DomainErrorCode.BR_33_SELF_INTERACTION_FORBIDDEN,
              'No puedes enviar solicitudes a tus propios inmuebles.',
              HttpStatus.FORBIDDEN,
              'Interacción no permitida',
            );
          }

          const active = await tx.officialRequest.findFirst({
            where: { tenantId: tenant.id, propertyId: property.id, status: 'ACTIVE' },
          });
          if (active) throw alreadyActiveError();

          const request = await tx.officialRequest.create({
            data: {
              tenantId: tenant.id,
              propertyId: property.id,
              origin: 'SEARCH',
              sentBy: 'TENANT',
              rulesConfirmed: true,
            },
          });

          await tx.interactionLog.create({
            data: {
              userId: tenant.id,
              propertyId: property.id,
              action: 'REQUEST',
              result: 'OFFICIAL_REQUEST_SEARCH',
            },
          });

          return {
            request,
            landlordId: property.landlord.id,
            neighborhood: property.neighborhood,
          };
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2034'
      ) {
        throw alreadyActiveError();
      }
      throw error;
    }

    await this.notifications
      .notifyUser({
        userId: created.landlordId,
        type: NotificationType.NEW_MESSAGE,
        title: 'Nueva solicitud oficial',
        content: `${tenant.fullName} envió una solicitud para tu inmueble en ${created.neighborhood}.`,
      })
      .catch(() => undefined);

    return toView(created.request);
  }

  async inbox(landlord: AuthenticatedUser, query: OfficialRequestsInboxQueryDto) {
    const properties = await this.prisma.property.findMany({
      where: { landlordId: landlord.id },
      select: { id: true },
    });

    const requestedPropId = query.propertyId ? BigInt(query.propertyId) : undefined;
    if (requestedPropId !== undefined && !properties.some((p) => p.id === requestedPropId)) {
      throw new DomainException(
        DomainErrorCode.RESOURCE_NOT_FOUND,
        'El inmueble no existe o no es tuyo.',
        HttpStatus.NOT_FOUND,
        'Inmueble no encontrado',
      );
    }

    const propertyIds =
      requestedPropId !== undefined ? [requestedPropId] : properties.map((p) => p.id);

    if (propertyIds.length === 0) {
      return { total: 0, limit: query.limit, offset: query.offset, items: [] };
    }

    const requests = await this.prisma.officialRequest.findMany({
      where: {
        propertyId: { in: propertyIds },
        status: 'ACTIVE',
        tenant: { status: 'ACTIVE', anonymizedAt: null },
      },
      include: {
        tenant: { select: { id: true, fullName: true, verified: true, profileScore: true } },
        property: { select: { id: true, type: true, neighborhood: true, address: true } },
      },
    });

    const tenantIds = Array.from(new Set(requests.map((r) => r.tenantId)));
    const ratingMap = new Map<string, { avgStars: number; totalRatings: number }>();

    if (tenantIds.length > 0) {
      const rows = await this.prisma.$queryRaw<TenantRatingSummaryRow[]>`
        SELECT "tenant_id", "avg_stars", "total_ratings"
        FROM "tenant_rating_summary"
        WHERE "tenant_id" = ANY(${tenantIds}::bigint[])
      `;
      for (const row of rows) {
        ratingMap.set(row.tenant_id.toString(), {
          avgStars: Number(row.avg_stars),
          totalRatings: row.total_ratings,
        });
      }
    }

    const weights = await this.activeWeights();

    const ranked = requests
      .map((request) => {
        const rating = ratingMap.get(request.tenantId.toString());
        const visibilityScore = calculateVisibilityScore({
          baseScore: request.tenant.profileScore ?? 0,
          verified: request.tenant.verified,
          avgStars: rating?.avgStars ?? 5,
          weights,
        });
        return { request, rating, visibilityScore };
      })
      .sort(
        (a, b) =>
          b.visibilityScore - a.visibilityScore ||
          b.request.createdAt.getTime() - a.request.createdAt.getTime(),
      );

    const page = ranked.slice(query.offset, query.offset + query.limit);
    return {
      total: ranked.length,
      limit: query.limit,
      offset: query.offset,
      items: page.map(({ request, rating, visibilityScore }) => ({
        id: request.id.toString(),
        origin: request.origin,
        sentBy: request.sentBy,
        status: request.status,
        rulesConfirmed: request.rulesConfirmed,
        createdAt: request.createdAt.toISOString(),
        visibilityScore,
        property: { ...request.property, id: request.property.id.toString() },
        tenant: {
          ...request.tenant,
          id: request.tenant.id.toString(),
          avgStars: rating?.totalRatings ? rating.avgStars : null,
          ratingsCount: rating?.totalRatings ?? 0,
        },
      })),
    };
  }

  async tenantInbox(tenantId: bigint) {
    const requests = await this.prisma.officialRequest.findMany({
      where: {
        tenantId,
        status: 'ACTIVE',
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      include: {
        property: {
          select: {
            id: true,
            type: true,
            neighborhood: true,
            address: true,
            price: true,
            landlord: { select: { id: true, fullName: true } },
          },
        },
      },
    });

    return {
      items: requests.map((r) => ({
        id: r.id.toString(),
        origin: r.origin,
        sentBy: r.sentBy,
        status: r.status,
        createdAt: r.createdAt.toISOString(),
        property: {
          id: r.property.id.toString(),
          type: r.property.type,
          neighborhood: r.property.neighborhood,
          address: r.property.address,
          price: Number(r.property.price),
          landlordName: r.property.landlord.fullName,
        },
      })),
    };
  }

  private async activeWeights() {
    const row = await this.prisma.rankingWeight.findFirst({ where: { active: true } });
    if (!row) return WEIGHTS_V1;
    return {
      scoreWeight: Number(row.scoreWeight),
      verifiedBonus: Number(row.verifiedBonus),
      starsWeight: Number(row.starsWeight),
    };
  }
}
