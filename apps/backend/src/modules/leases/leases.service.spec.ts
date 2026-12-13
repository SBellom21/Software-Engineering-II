jest.mock('../notifications/notifications.service', () => ({
  NotificationsService: jest.fn(),
}));

import { LeaseStatus, UserRole } from '@prisma/client';
import { DomainException } from '../../common/Exceptions/domain.exception';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuthenticatedUser } from '../auth/auth.guard';
import { NotificationsService } from '../notifications/notifications.service';
import { LeasesService } from './leases.service';

describe('LeasesService (BR-41)', () => {
  const tenantUser: AuthenticatedUser = {
    id: 3n,
    role: UserRole.TENANT,
    email: 'ana@test.co',
    googleId: null,
    fullName: 'Ana',
    verified: true,
  };

  it('impide calificar un arriendo si no está ENDED (BR-41)', async () => {
    const prisma = {
      lease: {
        findUnique: jest.fn().mockResolvedValue({
          id: 10n,
          tenantId: 3n,
          propertyId: 5n,
          status: LeaseStatus.ACTIVE,
          property: { id: 5n, landlordId: 2n },
        }),
      },
    } as unknown as PrismaService;

    const service = new LeasesService(prisma, {} as NotificationsService);
    await expect(service.createRating(tenantUser, 10n, { stars: 5, comment: null })).rejects.toBeInstanceOf(
      DomainException,
    );
  });
});
