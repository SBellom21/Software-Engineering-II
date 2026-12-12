import { HttpStatus, Injectable } from '@nestjs/common';
import {
  DomainErrorCode,
  LikeDecisionDto,
  SwipeDto,
} from '@arriendos/api-types';
import { NotificationType, Prisma } from '@prisma/client';
import { DomainException } from '../../common/Exceptions/domain.exception';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuthenticatedUser } from '../auth/auth.guard';
import { NotificationsService } from '../notifications/notifications.service';
import { calculateVisibilityScore } from '../scoring/domain/scoring.calculator';
import { assertDecisionAllowed, DecisionError } from './domain/like.decision';
import { LikeRuleError, validateCreateLike } from './domain/like.rules';
import { sanitizeLikesForTenant } from './domain/tenant.view';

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

function mapRuleErrorToHttpStatus(code: string): HttpStatus {
  switch (code) {
    case DomainErrorCode.RESOURCE_NOT_FOUND:
      return HttpStatus.NOT_FOUND;
    case DomainErrorCode.AUTH_FORBIDDEN_ROLE:
    case DomainErrorCode.BR_21_ACCOUNT_SUSPENDED:
    case DomainErrorCode.BR_33_SELF_INTERACTION_FORBIDDEN:
      return HttpStatus.FORBIDDEN;
    case DomainErrorCode.BR_48_PROPERTY_NOT_AVAILABLE:
      return HttpStatus.CONFLICT;
    default:
      return HttpStatus.UNPROCESSABLE_ENTITY;
  }
}

@Injectable()
export class InteractionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) {}

  async swipe(tenant: AuthenticatedUser, propertyId: bigint, dto: SwipeDto) {
    const [existingSwipeLog, existingLike] = await Promise.all([
      this.prisma.interactionLog.findFirst({
        where: {
          userId: tenant.id,
          propertyId,
          action: { in: ['LIKE', 'PASS'] },
        },
        select: { id: true },
      }),
      this.prisma.like.findUnique({
        where: { tenantId_propertyId: { tenantId: tenant.id, propertyId } },
        select: { id: true },
      }),
    ]);

    if (existingSwipeLog || existingLike) {
      throw new DomainException(
        DomainErrorCode.SWIPE_ALREADY_RECORDED,
        'Ya registraste una interacción previa sobre este inmueble.',
        HttpStatus.CONFLICT,
        'Interacción ya registrada',
      );
    }

    const property = await this.prisma.property.findUnique({
      where: { id: propertyId },
      include: { landlord: { select: { id: true, email: true, googleId: true } } },
    });

    const isSelfProperty = property ? isSameIdentity(tenant, property.landlord) : false;

    if (dto.direction === 'LEFT') {
      if (!property) {
        throw new DomainException(
          DomainErrorCode.RESOURCE_NOT_FOUND,
          'El inmueble no existe.',
          HttpStatus.NOT_FOUND,
          'Inmueble no encontrado',
        );
      }
      if (isSelfProperty) {
        throw new DomainException(
          DomainErrorCode.BR_33_SELF_INTERACTION_FORBIDDEN,
          'No puedes interactuar con tu propio inmueble.',
          HttpStatus.FORBIDDEN,
          'Interacción no permitida',
        );
      }

      await this.prisma.interactionLog.create({
        data: {
          userId: tenant.id,
          propertyId,
          action: 'PASS',
          result: 'PASS_SILENT',
        },
      });
      return { status: 'RECORDED', direction: 'LEFT' as const };
    }

    try {
      validateCreateLike({
        rulesConfirmed: dto.rulesConfirmed,
        propertyExists: Boolean(property),
        propertyStatus: property?.status ?? '',
        isSelfProperty,
        tenantRole: tenant.role,
        tenantStatus: 'ACTIVE',
      });
    } catch (error) {
      if (error instanceof LikeRuleError) {
        throw new DomainException(
          error.code as DomainErrorCode,
          error.message,
          mapRuleErrorToHttpStatus(error.code),
          'Regla de swipe incumplida',
        );
      }
      throw error;
    }

    const like = await this.prisma.$transaction(async (tx) => {
      const createdLike = await tx.like.create({
        data: {
          tenantId: tenant.id,
          propertyId,
          status: 'PENDING',
          rulesConfirmed: true,
        },
      });
      await tx.interactionLog.create({
        data: {
          userId: tenant.id,
          propertyId,
          action: 'LIKE',
          result: 'LIKE_PENDING',
        },
      });
      return createdLike;
    });

    await this.notifications
      .notifyUser({
        userId: property!.landlord.id,
        type: NotificationType.LIKE_RECEIVED,
        title: 'Nuevo Me gusta recibido',
        content: `${tenant.fullName} dio Me gusta a tu inmueble en ${property!.neighborhood}.`,
      })
      .catch(() => undefined);

    return {
      status: 'RECORDED',
      direction: 'RIGHT' as const,
      likeId: like.id.toString(),
    };
  }

  async landlordInbox(landlordId: bigint, propertyId: bigint) {
    const property = await this.prisma.property.findUnique({
      where: { id: propertyId },
      select: { id: true, landlordId: true, neighborhood: true, address: true },
    });

    if (!property || property.landlordId !== landlordId) {
      throw new DomainException(
        DomainErrorCode.RESOURCE_NOT_FOUND,
        'El inmueble no existe o no es tuyo.',
        HttpStatus.NOT_FOUND,
        'Inmueble no encontrado',
      );
    }

    const likes = await this.prisma.like.findMany({
      where: {
        propertyId,
        status: 'PENDING',
        tenant: { status: 'ACTIVE', anonymizedAt: null },
      },
      include: {
        tenant: { select: { id: true, fullName: true, verified: true, profileScore: true } },
      },
    });

    const tenantIds = Array.from(new Set(likes.map((l) => l.tenantId)));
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

    const weightRow = await this.prisma.rankingWeight.findFirst({ where: { active: true } });
    const weights = weightRow
      ? {
          scoreWeight: Number(weightRow.scoreWeight),
          verifiedBonus: Number(weightRow.verifiedBonus),
          starsWeight: Number(weightRow.starsWeight),
        }
      : WEIGHTS_V1;

    const ranked = likes
      .map((like) => {
        const rating = ratingMap.get(like.tenantId.toString());
        const visibilityScore = calculateVisibilityScore({
          baseScore: like.tenant.profileScore ?? 0,
          verified: like.tenant.verified,
          avgStars: rating?.avgStars ?? 5,
          weights,
        });
        return { like, rating, visibilityScore };
      })
      .sort(
        (a, b) =>
          b.visibilityScore - a.visibilityScore ||
          b.like.createdAt.getTime() - a.like.createdAt.getTime(),
      );

    return {
      property: {
        id: property.id.toString(),
        neighborhood: property.neighborhood,
        address: property.address,
      },
      items: ranked.map(({ like, rating, visibilityScore }) => ({
        likeId: like.id.toString(),
        createdAt: like.createdAt.toISOString(),
        visibilityScore,
        tenant: {
          id: like.tenant.id.toString(),
          fullName: like.tenant.fullName,
          verified: like.tenant.verified,
          profileScore: like.tenant.profileScore,
          avgStars: rating?.totalRatings ? rating.avgStars : null,
          ratingsCount: rating?.totalRatings ?? 0,
        },
      })),
    };
  }

  async decide(landlordId: bigint, likeId: bigint, dto: LikeDecisionDto) {
    const like = await this.prisma.like.findUnique({
      where: { id: likeId },
      include: {
        property: { select: { id: true, landlordId: true, neighborhood: true } },
        tenant: { select: { id: true, fullName: true } },
      },
    });

    if (!like) {
      throw new DomainException(
        DomainErrorCode.RESOURCE_NOT_FOUND,
        'El Me gusta no existe.',
        HttpStatus.NOT_FOUND,
        'Like no encontrado',
      );
    }

    if (like.property.landlordId !== landlordId) {
      throw new DomainException(
        DomainErrorCode.AUTH_FORBIDDEN_ROLE,
        'No puedes decidir sobre un inmueble que no te pertenece.',
        HttpStatus.FORBIDDEN,
        'Acceso denegado',
      );
    }

    const nextStatus = dto.decision === 'ACCEPT' ? 'ACCEPTED' : 'REJECTED';
    try {
      assertDecisionAllowed(like.status, nextStatus);
    } catch (error) {
      if (error instanceof DecisionError) {
        throw new DomainException(
          error.code as DomainErrorCode,
          error.message,
          HttpStatus.CONFLICT,
          'Decisión inmutable',
        );
      }
      throw error;
    }

    if (dto.decision === 'REJECT') {
      await this.prisma.$transaction([
        this.prisma.like.update({
          where: { id: likeId },
          data: { status: 'REJECTED', decidedAt: new Date() },
        }),
        this.prisma.interactionLog.create({
          data: {
            userId: landlordId,
            propertyId: like.propertyId,
            action: 'REJECT',
            result: 'LIKE_REJECTED_PRIVATE',
          },
        }),
      ]);

      // BR-13 / RNF-12: Rechazos son 100% privados, nunca se notifica al inquilino.
      return { likeId: like.id.toString(), decision: 'REJECTED' as const };
    }

    const result = await this.prisma.$transaction(async (tx) => {
      const now = new Date();
      await tx.like.update({
        where: { id: likeId },
        data: { status: 'ACCEPTED', decidedAt: now },
      });

      const match = await tx.match.create({
        data: { likeId: like.id },
      });

      const existingActiveReq = await tx.officialRequest.findFirst({
        where: {
          tenantId: like.tenantId,
          propertyId: like.propertyId,
          status: 'ACTIVE',
        },
      });

      const officialRequest =
        existingActiveReq ??
        (await tx.officialRequest.create({
          data: {
            tenantId: like.tenantId,
            propertyId: like.propertyId,
            matchId: match.id,
            origin: 'MATCH',
            sentBy: 'SYSTEM',
            status: 'ACTIVE',
            rulesConfirmed: true,
          },
        }));

      await tx.interactionLog.createMany({
        data: [
          {
            userId: landlordId,
            propertyId: like.propertyId,
            action: 'ACCEPT',
            result: 'LIKE_ACCEPTED',
          },
          {
            userId: like.tenantId,
            propertyId: like.propertyId,
            action: 'MATCH',
            result: `MATCH_${match.id.toString()}`,
          },
        ],
      });

      return {
        likeId: like.id.toString(),
        decision: 'ACCEPTED' as const,
        matchId: match.id.toString(),
        officialRequestId: officialRequest.id.toString(),
      };
    });

    await Promise.all([
      this.notifications.notifyUser({
        userId: like.tenantId,
        type: NotificationType.MATCH,
        title: '¡Nuevo Match!',
        content: `Tienes un Match para el inmueble en ${like.property.neighborhood}. Ya puedes chatear.`,
      }),
      this.notifications.notifyUser({
        userId: landlordId,
        type: NotificationType.MATCH,
        title: '¡Match confirmado!',
        content: `Hiciste Match con ${like.tenant.fullName} en ${like.property.neighborhood}.`,
      }),
    ]).catch(() => undefined);

    return result;
  }

  async myHistory(userId: bigint) {
    const [likes, logs] = await Promise.all([
      this.prisma.like.findMany({
        where: { tenantId: userId },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: 100,
      }),
      this.prisma.interactionLog.findMany({
        where: { userId, action: { in: ['LIKE', 'PASS', 'REQUEST', 'MATCH'] } },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: 100,
      }),
    ]);

    return {
      likes: sanitizeLikesForTenant(
        likes.map((l) => ({
          id: l.id.toString(),
          propertyId: l.propertyId.toString(),
          createdAt: l.createdAt.toISOString(),
          status: l.status,
          decidedAt: l.decidedAt?.toISOString() ?? null,
        })),
      ),
      actions: logs.map((log) => ({
        id: log.id.toString(),
        propertyId: log.propertyId?.toString() ?? null,
        action: log.action,
        createdAt: log.createdAt.toISOString(),
      })),
    };
  }
}
