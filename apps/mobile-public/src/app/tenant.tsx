import { PublicRegisterRole } from '@arriendos/api-types';
import { RoleHome } from '../components/RoleHome';
import { useAuth } from '../services/auth-context';

export default function TenantHome() {
  const { user } = useAuth();

  return (
    <RoleHome
      role={PublicRegisterRole.TENANT}
      title={user?.fullName ? `Hola, ${user.fullName}` : 'Hola, inquilino'}
      description="Tu espacio para buscar arriendos."
    />
  );
}
