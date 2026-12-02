import { HttpStatus, Injectable } from '@nestjs/common';
import { DomainErrorCode } from '@arriendos/api-types';
import { InteractionAction, Prisma } from '@prisma/client';
import { InteractionsErrorCode } from '../../common/errors/domain-exception';
import { fail, isSameIdentity, notFound, prismaCode } from '../../common/helpers';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuthenticatedUser } from '../auth/auth.guard';
import { FeedQueryDto, HistoryQueryDto, SwipeDto } from './swipe.controller';

/** RNF-12: el TENANT solo ve LIKE, PASS, REQUEST y MATCH; nunca las decisiones ACCEPT/REJECT. */
const TENANT_VISIBLE: InteractionAction[] = ['LIKE', 'PASS', 'REQUEST', 'MATCH'];

/** RNF-12: misma respuesta para cualquier segundo intento, sin revelar qué pasó antes. */
const alreadyRecorded = () =>
  fail(
    HttpStatus.CONFLICT,
    InteractionsErrorCode.SWIPE_ALREADY_RECORDED,
    'Ya registrado',
    'Ya registraste tu respuesta para este inmueble.',
  );

@Injectable()
export class SwipeService {
  constructor(private readonly prisma: PrismaService) {}

  /** Lote de inmuebles por cursor (id DESC). */
  async feed(tenant: AuthenticatedUser, query: FeedQueryDto) {
    // BR-33: cuentas LANDLORD de la misma persona (mismo correo o googleId); sus inmuebles no salen.
    const ownLandlords = await this.prisma.user.findMany({
      where: {
        role: 'LANDLORD',
        OR: [
          { email: { equals: tenant.email, mode: 'insensitive' } },
          ...(tenant.googleId ? [{ googleId: tenant.googleId }] : []),
        ],
      },
      select: { id: true },
    });
    const ownFilter = ownLandlords.length
      ? Prisma.sql`AND p.landlord_id NOT IN (${Prisma.join(ownLandlords.map((u) => u.id))})`
      : Prisma.empty;
    const cursorFilter = query.cursor ? Prisma.sql`AND p.id < ${query.cursor}` : Prisma.empty;

    // SQL a mano para el anti-join NOT EXISTS (usa el índice idx_interaction_logs_swipe_excl).
    // Se pide uno de más para saber si hay página siguiente.
    const rows = await this.prisma.$queryRaw<Array<{ id: bigint }>>(Prisma.sql`
      SELECT p.id
      FROM properties p
      JOIN users l ON l.id = p.landlord_id
      WHERE p.status = 'AVAILABLE'
        AND l.status = 'ACTIVE'
        AND l.anonymized_at IS NULL
        ${ownFilter}
        ${cursorFilter}
        AND NOT EXISTS (
          SELECT 1 FROM interaction_logs il
          WHERE il.user_id = ${tenant.id}
            AND il.property_id = p.id
            AND il.action IN ('LIKE', 'PASS')
        )
      ORDER BY p.id DESC
      LIMIT ${query.limit + 1}`);
    const ids = rows.slice(0, query.limit).map((row) => BigInt(row.id));
    const nextCursor = rows.length > query.limit ? ids[ids.length - 1]!.toString() : null;

    const properties = await this.prisma.property.findMany({
      where: { id: { in: ids } },
      orderBy: { id: 'desc' },
      include: {
        photos: { select: { storageRef: true, position: true }, orderBy: { position: 'asc' } },
        rules: { select: { ruleType: true, value: true } }, // para el modal de reglas (BR-09)
      },
    });

    return {
      // La tarjeta no incluye datos del arrendador.
      items: properties.map((p) => ({
        id: p.id.toString(),
        type: p.type,
        address: p.address,
        neighborhood: p.neighborhood,
        city: p.city,
        price: p.price.toString(),
        bedrooms: p.bedrooms,
        bathrooms: p.bathrooms,
        amenities: p.amenities,
        verified: p.verified,
        priceQualityScore: p.priceQualityScore,
        photos: p.photos,
        rules: p.rules,
        createdAt: p.createdAt.toISOString(),
      })),
      nextCursor,
      limit: query.limit,
    };
  }

  /** Orden: BR-09 (solo RIGHT) → existe → BR-48 → BR-33 → ya deslizado (409 uniforme, RNF-12). */
  async swipe(tenant: AuthenticatedUser, propertyId: bigint, dto: SwipeDto) {
    if (dto.direction === 'RIGHT' && dto.rulesConfirmed !== true) {
      throw fail(
        HttpStatus.UNPROCESSABLE_ENTITY,
        DomainErrorCode.BR_09_RULES_NOT_CONFIRMED,
        'Reglas sin confirmar',
        'Debes leer y confirmar las reglas del inmueble antes de dar Me gusta.',
      );
    }
    const action = dto.direction === 'RIGHT' ? 'LIKE' : 'PASS';

    try {
      // Serializable: dos swipes simultáneos sobre el mismo inmueble no se registran dos veces.
      return await this.prisma.$transaction(
        async (tx) => {
          const property = await tx.property.findUnique({
            where: { id: propertyId },
            include: { landlord: true },
          });
          if (!property) throw notFound('El inmueble no existe.');
          const landlordActive =
            property.landlord.status === 'ACTIVE' && !property.landlord.anonymizedAt;
          if (property.status !== 'AVAILABLE' || !landlordActive) {
            throw fail(
              HttpStatus.CONFLICT,
              InteractionsErrorCode.BR_48_PROPERTY_NOT_AVAILABLE,
              'Inmueble no disponible',
              'Este inmueble ya no está disponible.',
            );
          }
          if (isSameIdentity(tenant, property.landlord)) {
            throw fail(
              HttpStatus.FORBIDDEN,
              DomainErrorCode.BR_33_SELF_INTERACTION_FORBIDDEN,
              'Interacción no permitida',
              'No puedes interactuar con tus propios inmuebles.',
            );
          }

          const seen = await tx.interactionLog.findFirst({
            where: { userId: tenant.id, propertyId, action: { in: ['LIKE', 'PASS'] } },
          });
          if (seen) throw alreadyRecorded();

          if (action === 'LIKE') {
            await tx.like.create({
              data: { tenantId: tenant.id, propertyId, status: 'PENDING', rulesConfirmed: true },
            });
          }
          // BR-20: el PASS se registra igual que el LIKE, pero nunca se notifica (BR-10).
          const log = await tx.interactionLog.create({
            data: { userId: tenant.id, propertyId, action, result: `SWIPE_${dto.direction}` },
          });
          // Respuesta idéntica para LEFT y RIGHT.
          return {
            propertyId: propertyId.toString(),
            direction: dto.direction,
            recordedAt: log.createdAt.toISOString(),
          };
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );
    } catch (error) {
      // P2002: ya existía el like (uq tenant+property). P2034: la otra transacción ganó.
      if (prismaCode(error) === 'P2002' || prismaCode(error) === 'P2034') throw alreadyRecorded();
      throw error;
    }
  }

  /** Historial propio (interaction_logs), del más reciente al más antiguo, por cursor. */
  async history(user: AuthenticatedUser, query: HistoryQueryDto) {
    const isTenant = user.role === 'TENANT';
    if (isTenant && query.action && !TENANT_VISIBLE.includes(query.action)) {
      return { items: [], nextCursor: null, limit: query.limit };
    }

    const logs = await this.prisma.interactionLog.findMany({
      where: {
        userId: user.id,
        action: query.action ?? (isTenant ? { in: TENANT_VISIBLE } : undefined),
        id: query.cursor ? { lt: query.cursor } : undefined,
      },
      orderBy: { id: 'desc' },
      take: query.limit + 1,
      include: {
        property: {
          include: {
            photos: { select: { storageRef: true }, orderBy: { position: 'asc' }, take: 1 },
          },
        },
      },
    });
    const page = logs.slice(0, query.limit);
    const nextCursor = logs.length > query.limit ? page[page.length - 1]!.id.toString() : null;

    // Solo para el TENANT: su like y su solicitud oficial de cada inmueble.
    // RNF-12: del like nunca se leen status ni decided_at; un PENDING y un REJECTED se ven igual.
    const propertyIds = page.flatMap((log) => (log.propertyId ? [log.propertyId] : []));
    const [likes, requests] = isTenant
      ? await Promise.all([
          this.prisma.like.findMany({
            where: { tenantId: user.id, propertyId: { in: propertyIds } },
            select: {
              id: true,
              propertyId: true,
              rulesConfirmed: true,
              match: { select: { officialRequest: { select: { id: true } } } },
            },
          }),
          this.prisma.officialRequest.findMany({
            where: { tenantId: user.id, propertyId: { in: propertyIds } },
            orderBy: { createdAt: 'desc' },
          }),
        ])
      : [[], []];

    const items = page.map((log) => {
      const p = log.property;
      const item: Record<string, unknown> = {
        id: log.id.toString(),
        action: log.action,
        createdAt: log.createdAt.toISOString(),
        property: p && {
          id: p.id.toString(),
          type: p.type,
          neighborhood: p.neighborhood,
          city: p.city,
          price: p.price.toString(),
          status: p.status,
          coverPhotoRef: p.photos[0]?.storageRef ?? null,
        },
      };
      if (!isTenant) {
        item.result = log.result; // el LANDLORD ve sus propias decisiones
      } else if (log.action === 'LIKE') {
        const like = likes.find((l) => l.propertyId === log.propertyId);
        item.like = like && {
          id: like.id.toString(),
          rulesConfirmed: like.rulesConfirmed,
          matched: like.match !== null, // el Match sí se le notifica (BR-36)
          officialRequestId: like.match?.officialRequest?.id.toString() ?? null,
        };
      } else if (log.action === 'REQUEST' || log.action === 'MATCH') {
        // La solicitud del log: misma propiedad y origen, creada hasta el momento del log.
        const origin = log.action === 'REQUEST' ? 'SEARCH' : 'MATCH';
        const candidates = requests.filter(
          (r) => r.propertyId === log.propertyId && r.origin === origin,
        );
        const request = candidates.find((r) => r.createdAt <= log.createdAt) ?? candidates[0];
        item.officialRequest = request
          ? { id: request.id.toString(), origin: request.origin, status: request.status }
          : null;
      }
      return item;
    });

    return { items, nextCursor, limit: query.limit };
  }
}
