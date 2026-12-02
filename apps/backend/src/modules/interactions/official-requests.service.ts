import { HttpStatus, Injectable } from '@nestjs/common';
import { DomainErrorCode } from '@arriendos/api-types';
import { OfficialRequest, Prisma } from '@prisma/client';
import { InteractionsErrorCode } from '../../common/errors/domain-exception';
import { fail, isSameIdentity, notFound, prismaCode } from '../../common/helpers';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuthenticatedUser } from '../auth/auth.guard';
import { RatingsService } from '../ratings/ratings.service';
import { calculateVisibilityScore } from '../scoring/domain/scoring.calculator';
import { CreateOfficialRequestDto, InboxQueryDto } from './official-requests.controller';

/** Pesos v1 del plan (sección 2.3); se usan si no hay fila activa en ranking_weights. */
const WEIGHTS_V1 = { scoreWeight: 1, verifiedBonus: 15, starsWeight: 2 };

const alreadyActive = () =>
  fail(
    HttpStatus.CONFLICT,
    InteractionsErrorCode.OFFICIAL_REQUEST_ALREADY_ACTIVE,
    'Solicitud ya enviada',
    'Ya tienes una solicitud oficial activa para este inmueble.',
  );

@Injectable()
export class OfficialRequestsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ratings: RatingsService,
  ) {}

  /** Orden de validación: BR-40 → existe → BR-48 → BR-33 → duplicado ACTIVE. Registra el log (BR-20). */
  async create(tenant: AuthenticatedUser, dto: CreateOfficialRequestDto) {
    if (!dto.rulesConfirmed) {
      throw fail(
        HttpStatus.UNPROCESSABLE_ENTITY,
        InteractionsErrorCode.BR_40_RULES_NOT_CONFIRMED,
        'Reglas sin confirmar',
        'Debes leer y confirmar las reglas del inmueble antes de enviar la solicitud oficial.',
      );
    }
    try {
      // Serializable: dos envíos simultáneos del mismo inquilino no pueden crear dos solicitudes.
      return await this.prisma.$transaction(
        async (tx) => {
          const property = await tx.property.findUnique({
            where: { id: dto.propertyId },
            include: { landlord: { select: { email: true, googleId: true } } },
          });
          if (!property) throw notFound('El inmueble no existe.');
          if (property.status !== 'AVAILABLE') {
            throw fail(
              HttpStatus.CONFLICT,
              InteractionsErrorCode.BR_48_PROPERTY_NOT_AVAILABLE,
              'Inmueble no disponible',
              'Este inmueble ya no recibe solicitudes.',
            );
          }
          if (isSameIdentity(tenant, property.landlord)) {
            throw fail(
              HttpStatus.FORBIDDEN,
              DomainErrorCode.BR_33_SELF_INTERACTION_FORBIDDEN,
              'Interacción no permitida',
              'No puedes enviar solicitudes a tus propios inmuebles.',
            );
          }
          const active = await tx.officialRequest.findFirst({
            where: { tenantId: tenant.id, propertyId: property.id, status: 'ACTIVE' },
          });
          if (active) throw alreadyActive();

          const request = await tx.officialRequest.create({
            data: {
              tenantId: tenant.id,
              propertyId: property.id,
              origin: 'SEARCH',
              sentBy: 'TENANT',
              rulesConfirmed: true,
            },
          });
          // BR-20: toda interacción queda registrada.
          await tx.interactionLog.create({
            data: {
              userId: tenant.id,
              propertyId: property.id,
              action: 'REQUEST',
              result: 'OFFICIAL_REQUEST_SEARCH',
            },
          });
          return toView(request);
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );
    } catch (error) {
      if (prismaCode(error) === 'P2034') throw alreadyActive(); // la otra transacción ganó
      throw error;
    }
  }

  /** Solicitudes ACTIVE de los inmuebles del arrendador, ordenadas por VisibilityScore del inquilino. */
  async inbox(landlord: AuthenticatedUser, query: InboxQueryDto) {
    const properties = await this.prisma.property.findMany({
      where: { landlordId: landlord.id },
      select: { id: true },
    });
    if (query.propertyId !== undefined && !properties.some((p) => p.id === query.propertyId)) {
      throw notFound('El inmueble no existe o no es tuyo.');
    }
    const propertyIds =
      query.propertyId !== undefined ? [query.propertyId] : properties.map((p) => p.id);

    const requests = await this.prisma.officialRequest.findMany({
      where: {
        propertyId: { in: propertyIds },
        status: 'ACTIVE',
        // Suspendidos (BR-21) o anonimizados (Ley 1581) no aparecen. No se expone email ni contacto.
        tenant: { status: 'ACTIVE', anonymizedAt: null },
      },
      include: {
        tenant: { select: { id: true, fullName: true, verified: true, profileScore: true } },
        property: { select: { id: true, type: true, neighborhood: true, address: true } },
      },
    });

    // avg_stars sale de la vista tenant_rating_summary (5.00 si aún no tiene calificaciones).
    const [summaries, weights] = await Promise.all([
      this.ratings.getTenantSummaries(requests.map((r) => r.tenantId)),
      this.activeWeights(),
    ]);

    const ranked = requests
      .map((request) => {
        const rating = summaries.get(request.tenantId);
        const visibilityScore = calculateVisibilityScore({
          baseScore: request.tenant.profileScore ?? 0,
          verified: request.tenant.verified,
          avgStars: rating?.avgStars ?? 5,
          weights,
        });
        return { request, rating, visibilityScore };
      })
      // VisibilityScore DESC; en empate, la solicitud más reciente primero.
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
          // En la respuesta null = "sin calificaciones todavía" (el ranking sí usa 5.00).
          avgStars: rating?.totalRatings ? rating.avgStars : null,
          ratingsCount: rating?.totalRatings ?? 0,
        },
      })),
    };
  }

  /** Pesos activos de ranking_weights o los v1. */
  async activeWeights() {
    const row = await this.prisma.rankingWeight.findFirst({ where: { active: true } });
    if (!row) return WEIGHTS_V1;
    return {
      scoreWeight: Number(row.scoreWeight),
      verifiedBonus: Number(row.verifiedBonus),
      starsWeight: Number(row.starsWeight),
    };
  }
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
