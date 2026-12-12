import { sanitizeLikesForTenant } from './tenant.view';

describe('sanitizeLikesForTenant (RNF-12)', () => {
  it('oculta status y decidedAt en el historial del inquilino', () => {
    const output = sanitizeLikesForTenant([
      {
        id: '10',
        propertyId: '5',
        createdAt: '2026-12-10T10:00:00.000Z',
        status: 'REJECTED',
        decidedAt: '2026-12-10T11:00:00.000Z',
      },
    ]);

    expect(output).toEqual([
      {
        id: '10',
        propertyId: '5',
        createdAt: '2026-12-10T10:00:00.000Z',
      },
    ]);
    expect('status' in output[0]!).toBe(false);
    expect('decidedAt' in output[0]!).toBe(false);
  });
});
