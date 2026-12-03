import { SetMetadata } from '@nestjs/common';
import { UserRole } from '@arriendos/api-types';

export const ROLES_KEY = 'arriendos.roles';

/**
 * Exige uno de los roles indicados (además de un JWT válido).
 * Uso: @Roles(UserRole.TENANT) sobre el handler o la clase.
 */
export const Roles = (...roles: UserRole[]) => SetMetadata(ROLES_KEY, roles);
