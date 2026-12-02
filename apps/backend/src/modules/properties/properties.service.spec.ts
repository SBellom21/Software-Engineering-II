import { Prisma } from '@prisma/client';
import { PropertiesService } from './properties.service';

function makeRow(id: number) {
  return {
    id: BigInt(id),
    neighborhood: 'Chapinero',
    city: 'Bogotá',
    price: new Prisma.Decimal('1850000.50'),
    bedrooms: 2,
    bathrooms: 1,
    amenities: ['piscina', 'gym'],
    priceQualityScore: 70,
    verified: true,
    photos: [{ storageRef: 'photos/a.webp', position: 0 }],
    rules: [{ ruleType: 'PETS' as const, value: 'PERMITIDOS' }],
  };
}

describe('PropertiesService.swipeFeed', () => {
  let service: PropertiesService;
  let prisma: { property: { findMany: jest.Mock } };

  beforeEach(() => {
    prisma = { property: { findMany: jest.fn().mockResolvedValue([]) } };
    service = new PropertiesService(prisma as never);
  });

  const lastWhere = () => prisma.property.findMany.mock.calls[0][0].where;

  it('excluye propias, ya vistas, no AVAILABLE y arrendadores no activos', async () => {
    await service.swipeFeed({ tenantId: '7' });

    expect(lastWhere()).toEqual({
      status: 'AVAILABLE',
      landlordId: { not: BigInt(7) },
      landlord: { status: 'ACTIVE' },
      likes: { none: { tenantId: BigInt(7) } },
      interactionLogs: {
        none: { userId: BigInt(7), action: { in: ['LIKE', 'PASS'] } },
      },
      officialRequests: { none: { tenantId: BigInt(7), status: 'ACTIVE' } },
    });
  });

  it('la paginación usa cursor sobre el id con orden estable y no repite ni salta', async () => {
    // Página 1: 21 filas (take 21) -> se devuelven 20 y el cursor es el id 20.
    prisma.property.findMany.mockResolvedValueOnce(
      Array.from({ length: 21 }, (_, index) => makeRow(index + 1)),
    );
    const page1 = await service.swipeFeed({ tenantId: '7' });

    expect(page1.items.map((item) => item.id)).toEqual(
      Array.from({ length: 20 }, (_, index) => String(index + 1)),
    );
    expect(page1.nextCursor).toBe('20');

    // Página 2: continúa DESDE el id 20 (exclusive) sin repetir ni saltar.
    prisma.property.findMany.mockResolvedValueOnce(
      Array.from({ length: 20 }, (_, index) => makeRow(index + 21)),
    );
    const page2 = await service.swipeFeed({ tenantId: '7', cursor: page1.nextCursor ?? undefined });

    const secondWhere = prisma.property.findMany.mock.calls[1][0];
    expect(secondWhere.where.id).toEqual({ gt: BigInt(20) });
    expect(secondWhere.orderBy).toEqual({ id: 'asc' });
    expect(secondWhere.take).toBe(21);

    const ids2 = page2.items.map((item) => Number(item.id));
    expect(ids2[0]).toBe(21);
    expect(ids2).toHaveLength(20);
    expect(page2.items.some((item) => page1.items.some((seen) => seen.id === item.id))).toBe(false);
  });

  it('nextCursor es null cuando el lote queda incompleto', async () => {
    prisma.property.findMany.mockResolvedValue([makeRow(1), makeRow(2)]);
    const page = await service.swipeFeed({ tenantId: '7' });

    expect(page.items).toHaveLength(2);
    expect(page.nextCursor).toBeNull();
  });

  it('serializa ids y price como string y no expone nada de likes', async () => {
    prisma.property.findMany.mockResolvedValue([makeRow(42)]);
    const page = await service.swipeFeed({ tenantId: '7' });
    const [item] = page.items;
    if (!item) {
      throw new Error('esperaba un item en el feed');
    }

    expect(item.id).toBe('42');
    expect(item.price).toBe('1850000.5');
    expect(item.photos).toEqual([{ storageRef: 'photos/a.webp', position: 0 }]);
    expect(item.rules).toEqual([{ ruleType: 'PETS', value: 'PERMITIDOS' }]);
    expect(item.priceQualityScore).toBe(70);
    expect(item.verified).toBe(true);
    expect(Object.keys(item).sort()).toEqual([
      'amenities',
      'bathrooms',
      'bedrooms',
      'city',
      'id',
      'neighborhood',
      'photos',
      'price',
      'priceQualityScore',
      'rules',
      'verified',
    ]);
  });
});
