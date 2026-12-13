import { HttpStatus, Injectable } from '@nestjs/common';
import {
  CreateLeaseDto,
  CreateRatingDto,
  DomainErrorCode,
  EndLeaseDto,
} from '@arriendos/api-types';
import { LeaseStatus, NotificationType, Prisma, PropertyStatus, RatingTarget } from '@prisma/client';
import { DomainException } from '../../common/Exceptions/domain.exception';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuthenticatedUser } from '../auth/auth.guard';
import { NotificationsService } from '../notifications/notifications.service';

function parseIsoDateOrThrow(raw: string): Date {
  const d = new Date(`${raw}T00:00:00.000Z`);
  if (Number.isNaN(d.getTime()) || !d.toISOString().startsWith(raw)) {
    throw new DomainException(
      DomainErrorCode.VALIDATION_ERROR,
      `Fecha inválida: ${raw}`,
      HttpStatus.BAD_REQUEST,
      'Fecha inválida',
    );
  }
  return d;
}

function bogotaTodayIso(): string {
  return new Date(Date.now() - 5 * 3600 * 1000).toISOString().slice(0, 10);
}

@Injectable()
export class LeasesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) {}

  async create(user: AuthenticatedUser, dto: CreateLeaseDto) {
    const officialRequestId = BigInt(dto.officialRequestId);
    const startDate = parseIsoDateOrThrow(dto.startDate);
    const endDate = dto.endDate ? parseIsoDateOrThrow(dto.endDate) : null;
    if (endDate && endDate <= startDate) {
      throw new DomainException(
        DomainErrorCode.LEASE_INVALID_DATES,
        'endDate debe ser posterior a startDate.',
        HttpStatus.UNPROCESSABLE_ENTITY,
        'Fechas inválidas',
      );
    }

    const req = await this.prisma.officialRequest.findUnique({
      where: { id: officialRequestId },
      include: { property: { select: { id: true, landlordId: true, status: true, neighborhood: true } } },
    });

    if (!req) {
      throw new DomainException(
        DomainErrorCode.RESOURCE_NOT_FOUND,
        'La solicitud oficial no existe.',
        HttpStatus.NOT_FOUND,
        'Solicitud no encontrada',
      );
    }

    const isTenant = req.tenantId === user.id;
    const isLandlord = req.property.landlordId === user.id;
    if (!isTenant && !isLandlord) {
      throw new DomainException(
        DomainErrorCode.AUTH_FORBIDDEN_ROLE,
        'No participas en esta solicitud oficial.',
        HttpStatus.FORBIDDEN,
        'Acceso denegado',
      );
    }

    if (req.status !== 'ACTIVE') {
      throw new DomainException(
        DomainErrorCode.OFFICIAL_REQUEST_NOT_ACTIVE,
        'La solicitud oficial ya está cerrada.',
        HttpStatus.CONFLICT,
        'Solicitud cerrada',
      );
    }

    const existing = await this.prisma.lease.findFirst({
      where: { officialRequestId, status: { in: [LeaseStatus.PENDING, LeaseStatus.ACTIVE] } },
    });
    if (existing) {
      throw new DomainException(
        DomainErrorCode.LEASE_ALREADY_EXISTS,
        'Ya existe un contrato de arriendo en curso para esta solicitud.',
        HttpStatus.CONFLICT,
        'Arriendo existente',
      );
    }

    const created = await this.prisma.lease.create({
      data: {
        officialRequestId,
        tenantId: req.tenantId,
        propertyId: req.propertyId,
        startDate,
        endDate,
        status: LeaseStatus.PENDING,
        tenantConfirmed: isTenant,
        landlordConfirmed: isLandlord,
      },
      include: {
        property: { select: { id: true, neighborhood: true, address: true, landlordId: true } },
        tenant: { select: { id: true, fullName: true } },
        ratings: true,
      },
    });

    const otherId = isTenant ? req.property.landlordId : req.tenantId;
    await this.notifications
      .notifyUser({
        userId: otherId,
        type: NotificationType.LEASE_CONFIRMATION,
        title: 'Propuesta de arriendo',
        content: `${user.fullName} propuso iniciar el contrato en ${req.property.neighborhood}.`,
      })
      .catch(() => undefined);

    return this.toView(created);
  }

  async list(user: AuthenticatedUser) {
    const leases = await this.prisma.lease.findMany({
      where: {
        OR: [{ tenantId: user.id }, { property: { landlordId: user.id } }],
      },
      orderBy: { id: 'desc' },
      include: {
        property: { select: { id: true, neighborhood: true, address: true, landlordId: true } },
        tenant: { select: { id: true, fullName: true } },
        ratings: true,
      },
    });

    return { items: leases.map((l) => this.toView(l)) };
  }

  async confirm(user: AuthenticatedUser, leaseId: bigint) {
    const lease = await this.prisma.lease.findUnique({
      where: { id: leaseId },
      include: { property: { select: { id: true, landlordId: true, neighborhood: true } } },
    });

    if (!lease) {
      throw new DomainException(
        DomainErrorCode.RESOURCE_NOT_FOUND,
        'El arriendo no existe.',
        HttpStatus.NOT_FOUND,
        'Arriendo no encontrado',
      );
    }

    const isTenant = lease.tenantId === user.id;
    const isLandlord = lease.property.landlordId === user.id;
    if (!isTenant && !isLandlord) {
      throw new DomainException(
        DomainErrorCode.AUTH_FORBIDDEN_ROLE,
        'No participas en este contrato.',
        HttpStatus.FORBIDDEN,
        'Acceso denegado',
      );
    }

    if (lease.status !== LeaseStatus.PENDING) {
      throw new DomainException(
        DomainErrorCode.LEASE_INVALID_STATE,
        'Solo se pueden confirmar arriendos en estado PENDING.',
        HttpStatus.CONFLICT,
        'Estado inválido',
      );
    }

    const nextTenantConfirmed = lease.tenantConfirmed || isTenant;
    const nextLandlordConfirmed = lease.landlordConfirmed || isLandlord;
    const bothConfirmed = nextTenantConfirmed && nextLandlordConfirmed;

    try {
      const updated = await this.prisma.$transaction(async (tx) => {
        const res = await tx.lease.update({
          where: { id: leaseId },
          data: {
            tenantConfirmed: nextTenantConfirmed,
            landlordConfirmed: nextLandlordConfirmed,
            ...(bothConfirmed ? { status: LeaseStatus.ACTIVE } : {}),
          },
          include: {
            property: { select: { id: true, neighborhood: true, address: true, landlordId: true } },
            tenant: { select: { id: true, fullName: true } },
            ratings: true,
          },
        });

        if (bothConfirmed) {
          await tx.property.update({
            where: { id: lease.propertyId },
            data: { status: PropertyStatus.OCCUPIED },
          });
        }
        return res;
      });

      if (bothConfirmed) {
        await Promise.all([
          this.notifications.notifyUser({
            userId: lease.tenantId,
            type: NotificationType.LEASE_CONFIRMATION,
            title: 'Arriendo activo',
            content: `Tu arriendo en ${lease.property.neighborhood} ya está ACTIVE.`,
          }),
          this.notifications.notifyUser({
            userId: lease.property.landlordId,
            type: NotificationType.LEASE_CONFIRMATION,
            title: 'Arriendo activo',
            content: `Tu inmueble en ${lease.property.neighborhood} pasó a OCCUPIED (arriendo ACTIVE).`,
          }),
        ]).catch(() => undefined);
      }

      return this.toView(updated);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new DomainException(
          DomainErrorCode.LEASE_ACTIVE_CONFLICT,
          'El inmueble o el inquilino ya tiene otro arriendo ACTIVE.',
          HttpStatus.CONFLICT,
          'Conflicto de arriendo activo',
        );
      }
      throw error;
    }
  }

  async end(user: AuthenticatedUser, leaseId: bigint, dto: EndLeaseDto) {
    const lease = await this.prisma.lease.findUnique({
      where: { id: leaseId },
      include: { property: { select: { id: true, landlordId: true, neighborhood: true } } },
    });

    if (!lease) {
      throw new DomainException(
        DomainErrorCode.RESOURCE_NOT_FOUND,
        'El arriendo no existe.',
        HttpStatus.NOT_FOUND,
        'Arriendo no encontrado',
      );
    }

    const isTenant = lease.tenantId === user.id;
    const isLandlord = lease.property.landlordId === user.id;
    if (!isTenant && !isLandlord) {
      throw new DomainException(
        DomainErrorCode.AUTH_FORBIDDEN_ROLE,
        'No participas en este contrato.',
        HttpStatus.FORBIDDEN,
        'Acceso denegado',
      );
    }

    if (lease.status !== LeaseStatus.ACTIVE) {
      throw new DomainException(
        DomainErrorCode.LEASE_INVALID_STATE,
        'Solo se pueden finalizar arriendos en estado ACTIVE.',
        HttpStatus.CONFLICT,
        'Estado inválido',
      );
    }

    const endDate = parseIsoDateOrThrow(dto.endDate ?? bogotaTodayIso());
    if (endDate < lease.startDate) {
      throw new DomainException(
        DomainErrorCode.LEASE_INVALID_DATES,
        'La fecha de fin no puede ser anterior al inicio.',
        HttpStatus.UNPROCESSABLE_ENTITY,
        'Fechas inválidas',
      );
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const res = await tx.lease.update({
        where: { id: leaseId },
        data: { status: LeaseStatus.ENDED, endDate },
        include: {
          property: { select: { id: true, neighborhood: true, address: true, landlordId: true } },
          tenant: { select: { id: true, fullName: true } },
          ratings: true,
        },
      });
      await tx.property.update({
        where: { id: lease.propertyId },
        data: { status: PropertyStatus.AVAILABLE },
      });
      return res;
    });

    return this.toView(updated);
  }

  async createRating(user: AuthenticatedUser, leaseId: bigint, dto: CreateRatingDto) {
    const lease = await this.prisma.lease.findUnique({
      where: { id: leaseId },
      include: { property: { select: { id: true, landlordId: true } } },
    });

    if (!lease) {
      throw new DomainException(
        DomainErrorCode.RESOURCE_NOT_FOUND,
        'El arriendo no existe.',
        HttpStatus.NOT_FOUND,
        'Arriendo no encontrado',
      );
    }

    const isTenant = lease.tenantId === user.id;
    const isLandlord = lease.property.landlordId === user.id;
    if (!isTenant && !isLandlord) {
      throw new DomainException(
        DomainErrorCode.AUTH_FORBIDDEN_ROLE,
        'No participas en este arriendo.',
        HttpStatus.FORBIDDEN,
        'Acceso denegado',
      );
    }

    if (lease.status !== LeaseStatus.ENDED) {
      throw new DomainException(
        DomainErrorCode.BR_41_LEASE_NOT_ENDED,
        'Solo se puede calificar después de que el arriendo haya finalizado (ENDED).',
        HttpStatus.UNPROCESSABLE_ENTITY,
        'Arriendo no finalizado',
      );
    }

    try {
      const created = await this.prisma.rating.create({
        data: {
          leaseId,
          authorId: user.id,
          target: isTenant ? RatingTarget.PROPERTY : RatingTarget.TENANT,
          tenantId: isLandlord ? lease.tenantId : null,
          propertyId: isTenant ? lease.propertyId : null,
          stars: dto.stars,
          comment: dto.comment,
        },
      });

      return {
        id: created.id.toString(),
        leaseId: created.leaseId.toString(),
        target: created.target,
        stars: created.stars,
        comment: created.comment,
        createdAt: created.createdAt.toISOString(),
      };
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new DomainException(
          DomainErrorCode.RATING_ALREADY_SUBMITTED,
          'Ya enviaste tu calificación para este arriendo.',
          HttpStatus.CONFLICT,
          'Calificación ya registrada',
        );
      }
      throw error;
    }
  }

  private toView(l: {
    id: bigint;
    officialRequestId: bigint;
    tenantId: bigint;
    propertyId: bigint;
    startDate: Date;
    endDate: Date | null;
    status: LeaseStatus;
    tenantConfirmed: boolean;
    landlordConfirmed: boolean;
    property: { id: bigint; neighborhood: string; address: string; landlordId: bigint };
    tenant: { id: bigint; fullName: string };
    ratings: { id: bigint; authorId: bigint; stars: number }[];
  }) {
    return {
      id: l.id.toString(),
      officialRequestId: l.officialRequestId.toString(),
      tenantId: l.tenantId.toString(),
      propertyId: l.propertyId.toString(),
      startDate: l.startDate.toISOString().slice(0, 10),
      endDate: l.endDate ? l.endDate.toISOString().slice(0, 10) : null,
      status: l.status,
      tenantConfirmed: l.tenantConfirmed,
      landlordConfirmed: l.landlordConfirmed,
      property: {
        id: l.property.id.toString(),
        neighborhood: l.property.neighborhood,
        address: l.property.address,
        landlordId: l.property.landlordId.toString(),
      },
      tenant: { id: l.tenant.id.toString(), fullName: l.tenant.fullName },
      ratingsCount: l.ratings.length,
    };
  }
}
