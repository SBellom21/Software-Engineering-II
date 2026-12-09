import { PublicRegisterRole } from '@arriendos/api-types';
import { RoleHome } from '../components/RoleHome';

export default function LandlordHome() {
  return (
    <RoleHome
      role={PublicRegisterRole.LANDLORD}
      title="Hola, arrendador"
      description="Tu espacio para publicar y responder solicitudes."
    />
  );
}
