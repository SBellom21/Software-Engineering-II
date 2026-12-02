import { Injectable } from '@nestjs/common';
import { SwipeFeedItem, SwipeFeedResponse } from '@arriendos/api-types';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';

const FEED_PAGE_SIZE = 20;
const FEED_TAKE = FEED_PAGE_SIZE + 1;

export interface SwipeFeedInput {
  tenantId: string;
  cursor?: string;
}

const feedInclude = {
  photos: {
    orderBy: { position: 'asc' as const },
    select: { storageRef: true, position: true },
  },
  rules: { select: { ruleType: true, value: true } },
} satisfies Prisma.PropertyInclude;

type FeedRow = Prisma.PropertyGetPayload<{ include: typeof feedInclude }>;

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
      items: page.map((row) => this.toItem(row)),
      nextCursor: hasMore && last ? last.id.toString() : null,
    };
  }

  private toItem(row: FeedRow): SwipeFeedItem {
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
}
