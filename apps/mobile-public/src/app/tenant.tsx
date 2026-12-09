import { PublicRegisterRole } from '@arriendos/api-types';
import { RoleHome } from '../components/RoleHome';

export default function TenantHome() {
  return (
    <RoleHome
      role={PublicRegisterRole.TENANT}
      title="Hola, inquilino"
      description="Tu espacio para buscar arriendos."
    />
  );
}
