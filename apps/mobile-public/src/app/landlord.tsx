import { PublicRegisterRole } from '@arriendos/api-types';
import { RoleHome } from '../components/RoleHome';
import { useAuth } from '../services/auth-context';

export default function LandlordHome() {
  const { user } = useAuth();

  return (
    <RoleHome
      role={PublicRegisterRole.LANDLORD}
      title={user?.fullName ? `Hola, ${user.fullName}` : 'Hola, arrendador'}
      description="Tu espacio para publicar y responder solicitudes."
    />
  );
}
