import { PublicRegisterRole } from '@arriendos/api-types';
import { Redirect, router } from 'expo-router';
import { Button } from '../components/Button';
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
    return <Redirect href={user.role === 'LANDLORD' ? '/landlord' : '/tenant'} />;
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
      <Button
        label="Buscar un arriendo"
        accessibilityHint="Continúa con el registro como inquilino"
        onPress={() => goToRegister(PublicRegisterRole.TENANT)}
      />
      <Button
        label="Publicar un arriendo"
        variant="secondary"
        accessibilityHint="Continúa con el registro como arrendador"
        onPress={() => goToRegister(PublicRegisterRole.LANDLORD)}
      />
    </Screen>
  );
}
