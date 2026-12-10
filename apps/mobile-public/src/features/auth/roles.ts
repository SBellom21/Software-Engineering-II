import { PublicRegisterRole } from '@arriendos/api-types';
import { IconName } from '../../components/Icon';

export const ROLE_INFO: Record<
  PublicRegisterRole,
  { icon: IconName; choice: string; name: string; description: string }
> = {
  [PublicRegisterRole.TENANT]: {
    icon: 'search',
    choice: 'Busco un lugar',
    name: 'Arrendatario',
    description: 'Busca, desliza y postúlate a arriendos',
  },
  [PublicRegisterRole.LANDLORD]: {
    icon: 'house',
    choice: 'Tengo un inmueble',
    name: 'Arrendador',
    description: 'Publica inmuebles y revisa candidatos',
  },
};

export function parseRole(value: unknown): PublicRegisterRole | null {
  return Object.values(PublicRegisterRole).find((role) => role === value) ?? null;
}
