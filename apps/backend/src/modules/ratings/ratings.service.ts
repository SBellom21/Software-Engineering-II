import { HttpStatus, Injectable } from '@nestjs/common';
import { Prisma, Rating } from '@prisma/client';
import { LeasesErrorCode } from '../../common/errors/domain-exception';
import { fail, notFound } from '../../common/helpers';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuthenticatedUser } from '../auth/auth.guard';
import { findLeaseForParty } from '../leases/leases.service';
import { CreateRatingDto, PageQueryDto } from './ratings.controller';

/** Una fila de tenant_rating_summary o property_rating_summary. */
export interface RatingSummary {
  avgStars: number;
  totalRatings: number;
}

interface SummaryRow {
  id: bigint;
  avg_stars: Prisma.Decimal;
  total_ratings: bigint | number;
}

/** Lo que devuelve la vista cuando aún no hay calificaciones. */
const EMPTY_SUMMARY: RatingSummary = { avgStars: 5, totalRatings: 0 };

@Injectable()
export class RatingsService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * El TENANT califica el inmueble (PROPERTY) y el LANDLORD al inquilino (TENANT).
   * Solo con el arriendo ENDED (BR-41, también lo exige el trigger trg_ratings_lease_ended) y una vez.
   */
  async create(user: AuthenticatedUser, leaseId: bigint, dto: CreateRatingDto) {
    const { lease, party } = await findLeaseForParty(this.prisma, leaseId, user);
    if (lease.status !== 'ENDED') {
      throw fail(
        HttpStatus.CONFLICT,
        LeasesErrorCode.BR_41_LEASE_NOT_ENDED,
        'Arriendo sin finalizar',
        'Solo puedes calificar cuando el arriendo haya finalizado.',
      );
    }
    if (lease.ratings.some((r) => r.authorId === user.id)) {
      throw fail(
        HttpStatus.CONFLICT,
        LeasesErrorCode.RATING_ALREADY_SUBMITTED,
        'Calificación ya enviada',
        'Ya calificaste este arriendo. Las calificaciones no se pueden modificar.',
      );
    }
    const target = party === 'TENANT' ? 'PROPERTY' : 'TENANT';
    const rating = await this.prisma.rating.create({
      data: {
        leaseId: lease.id,
        authorId: user.id,
        target,
        tenantId: target === 'TENANT' ? lease.tenantId : null,
        propertyId: target === 'PROPERTY' ? lease.propertyId : null,
        stars: dto.stars,
        comment: dto.comment,
      },
    });
    return toView(rating);
  }

  async forTenant(tenantId: bigint, query: PageQueryDto) {
    const tenant = await this.prisma.user.findFirst({
      where: { id: tenantId, role: 'TENANT', anonymizedAt: null },
    });
    if (!tenant) throw notFound('El inquilino no existe.');
    const summary = (await this.getTenantSummaries([tenantId])).get(tenantId);
    return this.publicPage(tenantId, { target: 'TENANT', tenantId }, summary, query);
  }

  async forProperty(propertyId: bigint, query: PageQueryDto) {
    const property = await this.prisma.property.findUnique({ where: { id: propertyId } });
    if (!property) throw notFound('El inmueble no existe.');
    const summary = (await this.getPropertySummaries([propertyId])).get(propertyId);
    return this.publicPage(propertyId, { target: 'PROPERTY', propertyId }, summary, query);
  }

  /** TENANT: un resumen (su perfil). LANDLORD: un resumen por cada inmueble suyo. */
  async mine(user: AuthenticatedUser) {
    let received: Prisma.RatingWhereInput;
    let summaries: Array<{ target: 'TENANT' | 'PROPERTY'; subjectId: string } & RatingSummary>;
    if (user.role === 'TENANT') {
      received = { target: 'TENANT', tenantId: user.id };
      const summary = (await this.getTenantSummaries([user.id])).get(user.id) ?? EMPTY_SUMMARY;
      summaries = [{ target: 'TENANT', subjectId: user.id.toString(), ...summary }];
    } else {
      const ids = (await this.prisma.property.findMany({ where: { landlordId: user.id } })).map(
        (p) => p.id,
      );
      received = { target: 'PROPERTY', propertyId: { in: ids } };
      const byProperty = await this.getPropertySummaries(ids);
      summaries = ids.map((id) => ({
        target: 'PROPERTY' as const,
        subjectId: id.toString(),
        ...(byProperty.get(id) ?? EMPTY_SUMMARY),
      }));
    }
    const latest = (where: Prisma.RatingWhereInput) =>
      this.prisma.rating.findMany({ where, orderBy: { createdAt: 'desc' }, take: 100 });
    const [receivedRows, authoredRows] = await Promise.all([
      latest(received),
      latest({ authorId: user.id }),
    ]);
    return { summaries, received: receivedRows.map(toView), authored: authoredRows.map(toView) };
  }

  /**
   * Resúmenes en lote desde las vistas tenant_rating_summary / property_rating_summary.
   * Es la fuente de avg_stars para VisibilityScore (bandeja R2, búsqueda y likes de Tomás).
   */
  async getTenantSummaries(ids: bigint[]): Promise<Map<bigint, RatingSummary>> {
    if (ids.length === 0) return new Map();
    const rows = await this.prisma.$queryRaw<SummaryRow[]>`
      SELECT tenant_id AS id, avg_stars, total_ratings
      FROM tenant_rating_summary
      WHERE tenant_id IN (${Prisma.join(ids)})`;
    return toSummaryMap(rows);
  }

  async getPropertySummaries(ids: bigint[]): Promise<Map<bigint, RatingSummary>> {
    if (ids.length === 0) return new Map();
    const rows = await this.prisma.$queryRaw<SummaryRow[]>`
      SELECT property_id AS id, avg_stars, total_ratings
      FROM property_rating_summary
      WHERE property_id IN (${Prisma.join(ids)})`;
    return toSummaryMap(rows);
  }

  private async publicPage(
    subjectId: bigint,
    where: Prisma.RatingWhereInput,
    summary: RatingSummary | undefined,
    query: PageQueryDto,
  ) {
    const [total, rows] = await Promise.all([
      this.prisma.rating.count({ where }),
      this.prisma.rating.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take: query.limit,
        skip: query.offset,
      }),
    ]);
    return {
      subjectId: subjectId.toString(),
      summary: summary ?? EMPTY_SUMMARY,
      // En el perfil público no se muestra el autor ni el arriendo.
      items: rows.map((r) => ({
        id: r.id.toString(),
        stars: r.stars,
        comment: r.comment,
        createdAt: r.createdAt.toISOString(),
      })),
      total,
      limit: query.limit,
      offset: query.offset,
    };
  }
}

function toView(rating: Rating) {
  return {
    id: rating.id.toString(),
    leaseId: rating.leaseId.toString(),
    target: rating.target,
    subjectId: (
      (rating.target === 'TENANT' ? rating.tenantId : rating.propertyId) ?? ''
    ).toString(),
    stars: rating.stars,
    comment: rating.comment,
    createdAt: rating.createdAt.toISOString(),
  };
}

function toSummaryMap(rows: SummaryRow[]): Map<bigint, RatingSummary> {
  return new Map(
    rows.map((row) => [
      BigInt(row.id),
      { avgStars: Number(row.avg_stars), totalRatings: Number(row.total_ratings) },
    ]),
  );
}
