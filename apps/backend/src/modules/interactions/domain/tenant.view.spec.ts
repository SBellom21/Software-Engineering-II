import { toTenantVisibleReply, toTenantVisibleStatus } from './tenant.view';

describe('interactions/domain: vista del tenant (BR-13)', () => {
  it('muestra REJECTED igual que PENDING', () => {
    expect(toTenantVisibleStatus('REJECTED')).toBe(toTenantVisibleStatus('PENDING'));
    expect(toTenantVisibleReply('REJECTED')).toBe(toTenantVisibleReply('PENDING'));
    expect(toTenantVisibleReply('REJECTED')).toBe('no reply yet');
  });

  it('muestra ACCEPTED como ACCEPTED', () => {
    expect(toTenantVisibleStatus('ACCEPTED')).toBe('ACCEPTED');
    expect(toTenantVisibleReply('ACCEPTED')).toBe('matched');
  });

  it('nunca expone REJECTED en la vista del tenant', () => {
    for (const status of ['PENDING', 'ACCEPTED', 'REJECTED']) {
      expect(toTenantVisibleStatus(status)).not.toBe('REJECTED');
      expect(toTenantVisibleReply(status)).not.toBe('rejected');
    }
  });
});
