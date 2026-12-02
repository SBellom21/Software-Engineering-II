import { HttpStatus, Injectable } from '@nestjs/common';
import { Prisma, UserRole } from '@prisma/client';
import { InteractionsErrorCode, LeasesErrorCode } from '../../common/errors/domain-exception';
import { bogotaToday, fail, notFound, parseIsoDate, prismaCode } from '../../common/helpers';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuthenticatedUser } from '../auth/auth.guard';
import { CreateLeaseDto, EndLeaseDto, ListLeasesDto } from './leases.controller';

/** Datos que se cargan con cada arriendo para armar la respuesta. */
const LEASE_INCLUDE = {
  property: {
    select: {
      id: true,
      landlordId: true,
      type: true,
      neighborhood: true,
      address: true,
      landlord: { select: { fullName: true } },
    },
  },
  tenant: { select: { fullName: true } },
  ratings: { select: { authorId: true, stars: true, comment: true, createdAt: true } },
} satisfies Prisma.LeaseInclude;

type LeaseWithParties = Prisma.LeaseGetPayload<{ include: typeof LEASE_INCLUDE }>;

/** Qué parte del arriendo es el usuario (TENANT o LANDLORD), o null si no es parte. */
export function partyOf(user: AuthenticatedUser, tenantId: bigint, landlordId: bigint) {
  if (user.role === 'TENANT' && user.id === tenantId) return 'TENANT' as const;
  if (user.role === 'LANDLORD' && user.id === landlordId) return 'LANDLORD' as const;
  return null;
}

/** Carga un arriendo del que el usuario es parte. Si no es parte responde 404 (no revela que existe). */
export async function findLeaseForParty(
  prisma: PrismaService,
  leaseId: bigint,
  user: AuthenticatedUser,
) {
  const lease = await prisma.lease.findUnique({ where: { id: leaseId }, include: LEASE_INCLUDE });
  const party = lease && partyOf(user, lease.tenantId, lease.property.landlordId);
  if (!lease || !party) throw notFound('El arriendo no existe o no eres parte de él.');
  return { lease, party };
}

const invalidState = (detail: string) =>
  fail(
    HttpStatus.CONFLICT,
    LeasesErrorCode.LEASE_INVALID_STATE,
    'Estado del arriendo no válido',
    detail,
  );

const invalidDates = (detail: string) =>
  fail(
    HttpStatus.UNPROCESSABLE_ENTITY,
    LeasesErrorCode.LEASE_INVALID_DATES,
    'Fechas no válidas',
    detail,
  );

const propertyNotAvailable = () =>
  fail(
    HttpStatus.CONFLICT,
    InteractionsErrorCode.BR_48_PROPERTY_NOT_AVAILABLE,
    'Inmueble no disponible',
    'El inmueble ya no está disponible para un nuevo arriendo.',
  );

@Injectable()
export class LeasesService {
  constructor(private readonly prisma: PrismaService) {}

  /** Proponerlo cuenta como confirmación de quien lo propone; la otra parte confirma después. */
  async create(user: AuthenticatedUser, dto: CreateLeaseDto) {
    if (dto.endDate && dto.endDate <= dto.startDate) {
      throw invalidDates('La fecha de fin debe ser posterior a la de inicio.');
    }
    const request = await this.prisma.officialRequest.findUnique({
      where: { id: dto.officialRequestId },
      include: { property: true },
    });
    const party = request && partyOf(user, request.tenantId, request.property.landlordId);
    if (!request || !party)
      throw notFound('La solicitud oficial no existe o no eres parte de ella.');
    if (request.status !== 'ACTIVE') {
      throw fail(
        HttpStatus.CONFLICT,
        LeasesErrorCode.OFFICIAL_REQUEST_NOT_ACTIVE,
        'Solicitud cerrada',
        'La solicitud oficial ya está cerrada; no se puede crear un arriendo desde ella.',
      );
    }
    if (request.property.status !== 'AVAILABLE') throw propertyNotAvailable();
    const open = await this.prisma.lease.findFirst({
      where: { officialRequestId: request.id, status: { in: ['PENDING', 'ACTIVE'] } },
    });
    if (open) {
      throw fail(
        HttpStatus.CONFLICT,
        LeasesErrorCode.LEASE_ALREADY_EXISTS,
        'Arriendo ya propuesto',
        'Esta solicitud ya tiene un arriendo pendiente o activo.',
      );
    }

    const lease = await this.prisma.lease.create({
      data: {
        officialRequestId: request.id,
        tenantId: request.tenantId,
        propertyId: request.propertyId,
        startDate: dto.startDate,
        endDate: dto.endDate ?? null,
        status: 'PENDING',
        tenantConfirmed: party === 'TENANT',
        landlordConfirmed: party === 'LANDLORD',
      },
    });
    return this.getOne(user, lease.id);
  }

  /** Pasa a ACTIVE cuando ambas partes confirmaron; lo protegen los índices uq_leases_active_*. */
  async confirm(user: AuthenticatedUser, leaseId: bigint) {
    const { lease, party } = await findLeaseForParty(this.prisma, leaseId, user);
    if (lease.status !== 'PENDING')
      throw invalidState('Solo se puede confirmar un arriendo pendiente.');
    const tenantConfirmed = lease.tenantConfirmed || party === 'TENANT';
    const landlordConfirmed = lease.landlordConfirmed || party === 'LANDLORD';

    if (!tenantConfirmed || !landlordConfirmed) {
      // Cada parte escribe solo su propia confirmación, para no borrar la de la otra si confirman a la vez.
      const updated = await this.prisma.lease.update({
        where: { id: lease.id },
        data: party === 'TENANT' ? { tenantConfirmed: true } : { landlordConfirmed: true },
      });
      // Si la otra parte confirmó al mismo tiempo, ya están las dos: se activa ahora.
      if (!(updated.tenantConfirmed && updated.landlordConfirmed))
        return this.getOne(user, lease.id);
    }

    try {
      await this.prisma.$transaction(async (tx) => {
        // Solo una petición pasa el arriendo de PENDING a ACTIVE; si las dos partes llegan a la vez,
        // la segunda no actualiza nada y solo devuelve el arriendo ya activo.
        const { count } = await tx.lease.updateMany({
          where: { id: lease.id, status: 'PENDING' },
          data: { tenantConfirmed: true, landlordConfirmed: true, status: 'ACTIVE' },
        });
        if (count === 0) return;
        const property = await tx.property.findUnique({ where: { id: lease.propertyId } });
        if (property?.status !== 'AVAILABLE') throw propertyNotAvailable();
        // BR-48: el inmueble deja de recibir solicitudes y la solicitud que originó el arriendo se cierra.
        await tx.property.update({ where: { id: lease.propertyId }, data: { status: 'OCCUPIED' } });
        await tx.officialRequest.update({
          where: { id: lease.officialRequestId },
          data: { status: 'CLOSED' },
        });
      });
    } catch (error) {
      // uq_leases_active_property / uq_leases_active_tenant: ya hay un arriendo ACTIVE.
      if (prismaCode(error) === 'P2002') {
        throw fail(
          HttpStatus.CONFLICT,
          LeasesErrorCode.LEASE_ACTIVE_CONFLICT,
          'Arriendo activo existente',
          'El inmueble o el inquilino ya tienen un arriendo activo.',
        );
      }
      throw error;
    }
    return this.getOne(user, lease.id);
  }

  /** Cualquiera de las partes cierra un arriendo ACTIVE. endDate entre startDate y hoy (Bogotá). */
  async end(user: AuthenticatedUser, leaseId: bigint, dto: EndLeaseDto) {
    const today = parseIsoDate(bogotaToday())!;
    const endDate = dto.endDate ?? today;
    if (endDate > today) throw invalidDates('La fecha de fin no puede estar en el futuro.');

    const { lease } = await findLeaseForParty(this.prisma, leaseId, user);
    if (lease.status !== 'ACTIVE')
      throw invalidState('Solo se puede finalizar un arriendo activo.');
    if (endDate < lease.startDate)
      throw invalidDates('La fecha de fin no puede ser anterior a la de inicio.');

    await this.prisma.$transaction([
      this.prisma.lease.update({ where: { id: lease.id }, data: { status: 'ENDED', endDate } }),
      // Vuelve a AVAILABLE solo si seguía OCCUPIED (si el arrendador lo desactivó, se respeta).
      this.prisma.property.updateMany({
        where: { id: lease.propertyId, status: 'OCCUPIED' },
        data: { status: 'AVAILABLE' },
      }),
    ]);
    return this.getOne(user, lease.id);
  }

  /** GET /leases/:id. */
  async getOne(user: AuthenticatedUser, leaseId: bigint) {
    const { lease } = await findLeaseForParty(this.prisma, leaseId, user);
    return toView(user, lease);
  }

  /** GET /leases: como inquilino o como arrendador de sus inmuebles. */
  async list(user: AuthenticatedUser, query: ListLeasesDto) {
    const where: Prisma.LeaseWhereInput = {
      ...(user.role === 'TENANT' ? { tenantId: user.id } : { property: { landlordId: user.id } }),
      status: query.status,
    };
    const [total, leases] = await Promise.all([
      this.prisma.lease.count({ where }),
      this.prisma.lease.findMany({
        where,
        include: LEASE_INCLUDE,
        orderBy: { id: 'desc' },
        take: query.limit,
        skip: query.offset,
      }),
    ]);
    return {
      items: leases.map((lease) => toView(user, lease)),
      total,
      limit: query.limit,
      offset: query.offset,
    };
  }

  /** Para el borrado de 48 h (Ley 1581, Tomás): no se anonimiza a quien tiene un arriendo ACTIVE. */
  async hasActiveLease(user: { id: bigint; role: UserRole }): Promise<boolean> {
    if (user.role === 'ADMIN') return false;
    const owner =
      user.role === 'TENANT' ? { tenantId: user.id } : { property: { landlordId: user.id } };
    return (await this.prisma.lease.count({ where: { ...owner, status: 'ACTIVE' } })) > 0;
  }
}

/** Arriendo visto por una de sus partes. Ids como string y fechas como 'YYYY-MM-DD'. */
function toView(user: AuthenticatedUser, lease: LeaseWithParties) {
  const myRole = user.role === 'TENANT' ? 'TENANT' : 'LANDLORD';
  const counterpartId = myRole === 'TENANT' ? lease.property.landlordId : lease.tenantId;
  const mine = lease.ratings.find((r) => r.authorId === user.id);
  const isoDate = (date: Date) => date.toISOString().slice(0, 10);
  return {
    id: lease.id.toString(),
    officialRequestId: lease.officialRequestId.toString(),
    status: lease.status,
    startDate: isoDate(lease.startDate),
    endDate: lease.endDate ? isoDate(lease.endDate) : null,
    tenantConfirmed: lease.tenantConfirmed,
    landlordConfirmed: lease.landlordConfirmed,
    myRole,
    property: {
      id: lease.property.id.toString(),
      type: lease.property.type,
      neighborhood: lease.property.neighborhood,
      address: lease.property.address,
    },
    // La otra parte, sin email ni contacto.
    counterpart: {
      id: counterpartId.toString(),
      fullName: myRole === 'TENANT' ? lease.property.landlord.fullName : lease.tenant.fullName,
    },
    ratings: {
      mine: mine
        ? { stars: mine.stars, comment: mine.comment, createdAt: mine.createdAt.toISOString() }
        : null,
      counterpartSubmitted: lease.ratings.some((r) => r.authorId === counterpartId),
    },
    canRate: lease.status === 'ENDED' && !mine, // BR-41
  };
}
