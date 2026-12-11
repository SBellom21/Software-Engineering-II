import { UserRole } from '@arriendos/api-types';

/**
 * Claims del access token emitido por el backend (TokenService):
 * `sub` (id como string), `role` y `tokenVersion`. El rol viaja en el token;
 * el perfil completo (fullName, profileScore) se lee con GET /users/me.
 *
 * Decodificación sin dependencias: `atob` es nativo en Hermes desde RN 0.74
 * (la app usa RN 0.76) y en todos los navegadores. No se verifica la firma
 * en el cliente: solo se leen los claims para mostrar la sesión.
 */
export interface AccessTokenClaims {
  sub: string;
  role: UserRole;
  tokenVersion?: number;
}

function isUserRole(value: unknown): value is UserRole {
  return value === UserRole.TENANT || value === UserRole.LANDLORD || value === UserRole.ADMIN;
}

/** Base64url → texto UTF-8 (el JWT usa base64url sin relleno). */
function decodeBase64Url(segment: string): string {
  const base64 = segment.replace(/-/g, '+').replace(/_/g, '/');
  const padding = '='.repeat((4 - (base64.length % 4)) % 4);
  return atob(base64 + padding);
}

export function decodeAccessToken(token: string): AccessTokenClaims | null {
  try {
    const payloadSegment = token.split('.')[1];
    if (!payloadSegment) {
      return null;
    }
    const payload = JSON.parse(decodeBase64Url(payloadSegment)) as Record<string, unknown>;
    if (typeof payload.sub !== 'string' || !isUserRole(payload.role)) {
      return null;
    }
    return {
      sub: payload.sub,
      role: payload.role,
      tokenVersion: typeof payload.tokenVersion === 'number' ? payload.tokenVersion : undefined,
    };
  } catch {
    return null;
  }
}
