import { PublicRegisterRole } from '@arriendos/api-types';
import { Redirect, router } from 'expo-router';
import { ChoiceCard } from '../components/ChoiceCard';
import { Screen } from '../components/Screen';
import { TextLink } from '../components/TextLink';
import { useAuth } from '../services/auth-context';

/**
 * BR-02: el rol se elige ANTES de pedir credenciales. De aquí sale el
 * registro con el rol elegido; iniciar sesión vive en /login.
 */
export default function RoleScreen() {
  const { status, user } = useAuth();

  if (status === 'loading') {
    return null;
  }
  if (status === 'authenticated' && user) {
    // La puerta de / decide entre home y cuestionario (BR-19).
    return <Redirect href="/" />;
  }

  const goToRegister = (role: PublicRegisterRole) => {
    router.push({ pathname: '/register', params: { role } });
  };

  return (
    <Screen
      title="Arriendos Bogotá D.C."
      subtitle="Elige qué quieres hacer para continuar con tu registro."
      footer={
        <TextLink
          label="¿Ya tienes cuenta? Inicia sesión"
          onPress={() => router.push('/login')}
        />
      }
    >
      <ChoiceCard
        title="Buscar un arriendo"
        description="Encuentra apartamentos para ti."
        icon="search"
        accessibilityHint="Continúa con el registro como inquilino"
        onPress={() => goToRegister(PublicRegisterRole.TENANT)}
      />
      <ChoiceCard
        title="Publicar un arriendo"
        description="Publica tu apartamento y responde solicitudes."
        icon="home"
        accessibilityHint="Continúa con el registro como arrendador"
        onPress={() => goToRegister(PublicRegisterRole.LANDLORD)}
      />
    </Screen>
  );
}
