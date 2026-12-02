import { HttpException } from '@nestjs/common';
import { XUserIdGuard } from '../interactions';
import { PropertiesController } from './properties.controller';

describe('PropertiesController', () => {
  let controller: PropertiesController;
  let service: { swipeFeed: jest.Mock };

  const tenant = { id: '7', role: 'TENANT', status: 'ACTIVE', verified: false, profileScore: 80 };
  const landlord = { id: '8', role: 'LANDLORD', status: 'ACTIVE', verified: false, profileScore: 60 };

  beforeEach(() => {
    service = { swipeFeed: jest.fn().mockResolvedValue({ items: [], nextCursor: null }) };
    controller = new PropertiesController(service as never);
  });

  it('reutiliza el guard temporal x-user-id de interactions', () => {
    const guards: unknown[] = Reflect.getMetadata('__guards__', PropertiesController) ?? [];
    expect(guards).toContain(XUserIdGuard);
  });

  it('solo un TENANT puede ver el feed', async () => {
    const error = await controller.swipeFeed(landlord as never, {}).catch((caught) => caught);

    expect(error).toBeInstanceOf(HttpException);
    expect((error as HttpException).getStatus()).toBe(403);
    expect((error as HttpException).getResponse()).toMatchObject({ code: 'ROLE_FORBIDDEN' });
    expect(service.swipeFeed).not.toHaveBeenCalled();
  });

  it('pasa el id autenticado como tenant y el cursor de la query', async () => {
    await controller.swipeFeed(tenant as never, { cursor: '99' });

    expect(service.swipeFeed).toHaveBeenCalledWith({ tenantId: '7', cursor: '99' });
  });
});
