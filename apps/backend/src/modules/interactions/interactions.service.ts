import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { DomainErrorCode } from '@arriendos/api-types';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { calculateVisibilityScore } from '../scoring';
import { DecisionError, DecisionValue, assertDecisionAllowed } from './domain/like.decision';
import { LikeRuleError, validateCreateLike } from './domain/like.rules';
import { toTenantVisibleReply, toTenantVisibleStatus } from './domain/tenant.view';

export interface SwipeInput {
  tenantId: string;
  propertyId: string;
  direction: 'LEFT' | 'RIGHT';
  rulesConfirmed: boolean;
}

export interface DecisionInput {
  landlordId: string;
  likeId: string;
  decision: DecisionValue;
}

const STATUS_BY_CODE: Record<string, HttpStatus> = {
  [DomainErrorCode.RESOURCE_NOT_FOUND]: HttpStatus.NOT_FOUND,
  [DomainErrorCode.BR_09_RULES_NOT_CONFIRMED]: HttpStatus.BAD_REQUEST,
  [DomainErrorCode.BR_46_SURVEY_INCOMPLETE]: HttpStatus.BAD_REQUEST,
  [DomainErrorCode.VALIDATION_ERROR]: HttpStatus.BAD_REQUEST,
  PROPERTY_NOT_AVAILABLE: HttpStatus.BAD_REQUEST,
  PROPERTY_NOT_AVAILABLE_ON_ACCEPT: HttpStatus.CONFLICT,
  ROLE_FORBIDDEN: HttpStatus.FORBIDDEN,
  [DomainErrorCode.BR_21_ACCOUNT_SUSPENDED]: HttpStatus.FORBIDDEN,
  [DomainErrorCode.BR_33_SELF_INTERACTION_FORBIDDEN]: HttpStatus.FORBIDDEN,
  FORBIDDEN: HttpStatus.FORBIDDEN,
  [DomainErrorCode.BR_49_DECISION_IMMUTABLE]: HttpStatus.CONFLICT,
  SWIPE_ALREADY_RECORDED: HttpStatus.CONFLICT,
  RANKING_WEIGHT_MISSING: HttpStatus.SERVICE_UNAVAILABLE,
};

const TITLE_BY_CODE: Record<string, string> = {
  [DomainErrorCode.RESOURCE_NOT_FOUND]: 'Recurso no encontrado',
  [DomainErrorCode.BR_09_RULES_NOT_CONFIRMED]: 'Reglas no confirmadas',
  [DomainErrorCode.BR_46_SURVEY_INCOMPLETE]: 'Cuestionario incompleto',
  [DomainErrorCode.VALIDATION_ERROR]: 'Solicitud inválida',
  PROPERTY_NOT_AVAILABLE: 'Propiedad no disponible',
  PROPERTY_NOT_AVAILABLE_ON_ACCEPT: 'Propiedad no disponible',
  ROLE_FORBIDDEN: 'Prohibido',
  [DomainErrorCode.BR_21_ACCOUNT_SUSPENDED]: 'Cuenta suspendida',
  [DomainErrorCode.BR_33_SELF_INTERACTION_FORBIDDEN]: 'Interacción propia prohibida',
  FORBIDDEN: 'Prohibido',
  [DomainErrorCode.BR_49_DECISION_IMMUTABLE]: 'Decisión inmutable',
  SWIPE_ALREADY_RECORDED: 'Valoración ya registrada',
  RANKING_WEIGHT_MISSING: 'Configuración de ranking no disponible',
};

@Injectable()
export class InteractionsService {
  constructor(private readonly prisma: PrismaService) {}

  private raise(code: string, detail: string): never {
    const status = STATUS_BY_CODE[code] ?? HttpStatus.INTERNAL_SERVER_ERROR;
    const title = TITLE_BY_CODE[code] ?? 'Error';
    throw new HttpException({ title, detail, code }, status);
  }

  private translateDomainError(error: unknown): never {
    if (error instanceof LikeRuleError || error instanceof DecisionError) {
      this.raise(error.code, error.message);
    }
    throw error;
  }

  async swipe(input: SwipeInput) {
    const tenantId = BigInt(input.tenantId);
    const propertyId = BigInt(input.propertyId);

    const [tenant, property] = await Promise.all([
      this.prisma.user.findUnique({ where: { id: tenantId } }),
      this.prisma.property.findUnique({ where: { id: propertyId } }),
    ]);
    if (!tenant) {
      this.raise(DomainErrorCode.RESOURCE_NOT_FOUND, 'El usuario no existe.');
    }
    if (!property) {
      this.raise(DomainErrorCode.RESOURCE_NOT_FOUND, 'La propiedad no existe.');
    }

    // 409 uniforme: sin revelar si el primer swipe fue like, pass o rechazo.
    const existingLike = await this.prisma.like.findUnique({
      where: { tenantId_propertyId: { tenantId, propertyId } },
    });
    const existingPass = await this.prisma.interactionLog.findFirst({
      where: { userId: tenantId, propertyId, action: { in: ['LIKE', 'PASS'] } },
    });
    if (existingLike || existingPass) {
      this.raise('SWIPE_ALREADY_RECORDED', 'Este inmueble ya fue valorado.');
    }

    if (input.direction === 'LEFT') {
      if (tenant.role !== 'TENANT') {
        this.raise('ROLE_FORBIDDEN', 'Solo los arrendatarios pueden valorar inmuebles.');
      }
      if (tenant.status !== 'ACTIVE') {
        this.raise(
          DomainErrorCode.BR_21_ACCOUNT_SUSPENDED,
          'La cuenta no está activa y no puede interactuar.',
        );
      }
      const log = await this.prisma.interactionLog.create({
        data: { userId: tenantId, propertyId, action: 'PASS', result: 'PASS' },
      });
      return { direction: 'LEFT' as const, action: 'PASS', recordedAt: log.createdAt.toISOString() };
    }

    try {
      validateCreateLike({
        rulesConfirmed: input.rulesConfirmed,
        propertyExists: true,
        propertyStatus: property.status,
        propertyLandlordId: property.landlordId.toString(),
        tenantId: tenantId.toString(),
        tenantRole: tenant.role,
        tenantStatus: tenant.status,
        profileScore: tenant.profileScore,
      });
    } catch (error) {
      this.translateDomainError(error);
    }

    try {
      const [like, log] = await this.prisma.$transaction(async (tx) => {
        const created = await tx.like.create({
          data: { tenantId, propertyId, status: 'PENDING', rulesConfirmed: true },
        });
        const interaction = await tx.interactionLog.create({
          data: { userId: tenantId, propertyId, action: 'LIKE', result: 'PENDING' },
        });
        return [created, interaction] as const;
      });
      return {
        direction: 'RIGHT' as const,
        likeId: like.id.toString(),
        status: like.status,
        recordedAt: log.createdAt.toISOString(),
      };
    } catch (error) {
      // Carrera: el unique (tenantId, propertyId) garantiza el mismo 409 uniforme.
      if ((error as { code?: string })?.code === 'P2002') {
        this.raise('SWIPE_ALREADY_RECORDED', 'Este inmueble ya fue valorado.');
      }
      throw error;
    }
  }

  async decide(input: DecisionInput) {
    const like = await this.prisma.like.findUnique({
      where: { id: BigInt(input.likeId) },
      include: { property: { select: { landlordId: true, status: true } } },
    });
    if (!like) {
      this.raise(DomainErrorCode.RESOURCE_NOT_FOUND, 'El like no existe.');
    }
    if (like.property.landlordId.toString() !== input.landlordId) {
      this.raise('FORBIDDEN', 'Solo el dueño de la propiedad puede decidir este like.');
    }

    try {
      assertDecisionAllowed(like.status, input.decision);
    } catch (error) {
      this.translateDomainError(error);
    }

    // Solo al aceptar: una propiedad que dejó de estar AVAILABLE (p. ej.
    // desactivada) no puede generar Match ni solicitud (409, no 400).
    if (input.decision === 'ACCEPTED' && like.property.status !== 'AVAILABLE') {
      this.raise(
        'PROPERTY_NOT_AVAILABLE_ON_ACCEPT',
        'La propiedad ya no está disponible; no se puede aceptar el like.',
      );
    }

    const landlordId = BigInt(input.landlordId);

    if (input.decision === 'REJECTED') {
      await this.prisma.$transaction([
        this.prisma.like.update({
          where: { id: like.id },
          data: { status: 'REJECTED', decidedAt: new Date() },
        }),
        this.prisma.interactionLog.create({
          data: { userId: landlordId, propertyId: like.propertyId, action: 'REJECT', result: 'REJECTED' },
        }),
      ]);
      return { likeId: like.id.toString(), status: 'REJECTED' as const };
    }

    try {
      const matchId = await this.prisma.$transaction(async (tx) => {
        const updated = await tx.like.updateMany({
          where: { id: like.id, status: 'PENDING' },
          data: { status: 'ACCEPTED', decidedAt: new Date() },
        });
        if (updated.count !== 1) {
          throw new DecisionError(
            DomainErrorCode.BR_49_DECISION_IMMUTABLE,
            'La decisión sobre este like ya fue tomada y no puede modificarse.',
          );
        }
        const match = await tx.match.create({ data: { likeId: like.id } });
        const request = await tx.officialRequest.create({
          data: {
            tenantId: like.tenantId,
            propertyId: like.propertyId,
            matchId: match.id,
            origin: 'MATCH',
            sentBy: 'SYSTEM',
            rulesConfirmed: true,
          },
        });
        await tx.interactionLog.create({
          data: { userId: landlordId, propertyId: like.propertyId, action: 'ACCEPT', result: 'ACCEPTED' },
        });
        await tx.interactionLog.create({
          data: { userId: like.tenantId, propertyId: like.propertyId, action: 'MATCH', result: 'MATCH' },
        });
        await tx.notification.create({
          data: {
            userId: like.tenantId,
            type: 'MATCH',
            content: `¡Hay match con la propiedad ${like.propertyId.toString()}! Ya puedes chatear.`,
          },
        });
        return { matchId: match.id, requestId: request.id };
      });
      return {
        likeId: like.id.toString(),
        status: 'ACCEPTED' as const,
        matchId: matchId.matchId.toString(),
        requestId: matchId.requestId.toString(),
      };
    } catch (error) {
      this.translateDomainError(error);
    }
  }

  async landlordInbox(landlordId: string, propertyId: string) {
    const property = await this.prisma.property.findUnique({ where: { id: BigInt(propertyId) } });
    if (!property) {
      this.raise(DomainErrorCode.RESOURCE_NOT_FOUND, 'La propiedad no existe.');
    }
    if (property.landlordId.toString() !== landlordId) {
      this.raise('FORBIDDEN', 'Solo el dueño de la propiedad puede ver su bandeja.');
    }

    const weights = await this.prisma.rankingWeight.findFirst({ where: { active: true } });
    if (!weights) {
      this.raise(
        'RANKING_WEIGHT_MISSING',
        'No hay un RankingWeight activo; ejecuta el seed de prisma (1.00 / 15.00 / 2.00).',
      );
    }

    const likes = await this.prisma.like.findMany({
      where: { propertyId: property.id, status: 'PENDING' },
      include: { tenant: { select: { id: true, fullName: true, profileScore: true, verified: true } } },
      orderBy: { createdAt: 'desc' },
    });

    // Vista de la DB (ya existe): COALESCE(AVG, 5.00) por tenant.
    const avgStarsByTenant = new Map<string, number>();
    if (likes.length > 0) {
      const tenantIds = likes.map((like) => like.tenantId);
      const rows = await this.prisma.$queryRaw<
        Array<{ tenant_id: bigint; avg_stars: unknown }>
      >`SELECT "tenant_id", "avg_stars" FROM "tenant_rating_summary" WHERE "tenant_id" IN (${Prisma.join(tenantIds)})`;
      for (const row of rows) {
        avgStarsByTenant.set(row.tenant_id.toString(), Number(row.avg_stars));
      }
    }

    const activeWeights = {
      scoreWeight: Number(weights.scoreWeight),
      verifiedBonus: Number(weights.verifiedBonus),
      starsWeight: Number(weights.starsWeight),
    };

    const ranked = likes.map((like) => {
      const avgStars = avgStarsByTenant.get(like.tenantId.toString()) ?? 5;
      const visibilityScore = calculateVisibilityScore({
        baseScore: like.tenant.profileScore ?? 0,
        verified: like.tenant.verified,
        avgStars,
        weights: activeWeights,
      });
      return {
        likeId: like.id.toString(),
        tenant: {
          id: like.tenant.id.toString(),
          fullName: like.tenant.fullName,
          profileScore: like.tenant.profileScore,
          verified: like.tenant.verified,
        },
        visibilityScore,
        createdAt: like.createdAt.toISOString(),
      };
    });
    ranked.sort((a, b) => b.visibilityScore - a.visibilityScore);

    return { propertyId: property.id.toString(), likes: ranked };
  }

  async myHistory(userId: string) {
    const tenantId = BigInt(userId);
    const [likes, logs] = await Promise.all([
      this.prisma.like.findMany({
        where: { tenantId },
        include: { property: { select: { id: true, address: true, neighborhood: true } } },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.interactionLog.findMany({
        where: { userId: tenantId },
        orderBy: { createdAt: 'desc' },
      }),
    ]);

    return {
      likes: likes.map((like) => ({
        likeId: like.id.toString(),
        property: {
          id: like.property.id.toString(),
          address: like.property.address,
          neighborhood: like.property.neighborhood,
        },
        status: toTenantVisibleStatus(like.status),
        reply: toTenantVisibleReply(like.status),
        createdAt: like.createdAt.toISOString(),
      })),
      interactions: logs.map((log) => ({
        action: log.action,
        propertyId: log.propertyId?.toString() ?? null,
        // Nunca exponer REJECTED al tenant (BR-13).
        result: log.result === 'REJECTED' ? 'PENDING' : log.result,
        createdAt: log.createdAt.toISOString(),
      })),
    };
  }
}
