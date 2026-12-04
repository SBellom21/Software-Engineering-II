import { PropertyType } from '@arriendos/api-types';
import { DomainException } from '../../common/Exceptions/domain.exception';
import { PrismaService } from '../../common/prisma/prisma.service';
import { PropertiesService } from './properties.service';

describe('PropertiesService', () => {
  it('rechaza creación de inmueble fuera de Bogotá D.C. (BR-28)', async () => {
    const prisma = {
      $queryRaw: jest.fn().mockResolvedValue([]),
    } as unknown as PrismaService;

    const service = new PropertiesService(prisma);

    await expect(
      service.createProperty(10n, {
        type: PropertyType.APARTMENT,
        address: 'Calle 10 # 40-20',
        neighborhood: 'El Poblado',
        latitude: 6.2088,
        longitude: -75.568,
        price: 2500000,
        bedrooms: 2,
        bathrooms: 2,
        amenities: [],
        rules: [],
        photoStorageRefs: [],
        surveyAnswers: {
          bedrooms: 2,
          bathrooms: 2,
          hasLivingRoom: true,
          hasDiningRoom: true,
          hasParking: true,
          physicalCondition: 'GOOD_5_TO_15Y',
          lightingAndFinishes: 'GOOD',
          securityAndTransport: 'GUARD_24H_AND_TRANSIT',
        },
      }),
    ).rejects.toBeInstanceOf(DomainException);
  });

  it('impide desactivar inmueble si tiene un arriendo ACTIVE (BR-32)', async () => {
    const prisma = {
      property: {
        findUnique: jest.fn().mockResolvedValue({ id: 5n, landlordId: 10n }),
      },
      lease: {
        findFirst: jest.fn().mockResolvedValue({ id: 99n }),
      },
    } as unknown as PrismaService;

    const service = new PropertiesService(prisma);
    await expect(service.deactivateProperty(10n, 5n)).rejects.toBeInstanceOf(DomainException);
  });
});
