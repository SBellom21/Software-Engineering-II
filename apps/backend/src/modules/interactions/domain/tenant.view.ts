export type TenantVisibleStatus = 'PENDING' | 'ACCEPTED';

/**
 * Vista del tenant (BR-13): REJECTED se expone igual que PENDING.
 * El tenant nunca ve REJECTED en ninguna respuesta.
 */
export function toTenantVisibleStatus(status: string): TenantVisibleStatus {
  return status === 'ACCEPTED' ? 'ACCEPTED' : 'PENDING';
}

export type TenantVisibleReply = 'no reply yet' | 'matched';

/** Etiqueta de respuesta para el tenant: REJECTED y PENDING son "no reply yet". */
export function toTenantVisibleReply(status: string): TenantVisibleReply {
  return status === 'ACCEPTED' ? 'matched' : 'no reply yet';
}
