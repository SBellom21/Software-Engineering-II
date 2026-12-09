import { Redirect } from 'expo-router';
import { LoadingScreen } from '../components/LoadingScreen';
import { useAuth } from '../services/auth-context';

/**
 * Puerta de sesión: mientras se restaura el refresh token no se pinta ninguna
 * pantalla; después se redirige según sesión y rol (BR-01: cuentas por rol).
 */
export default function Index() {
  const { status, user } = useAuth();

  if (status === 'loading') {
    return <LoadingScreen />;
  }

  if (status === 'authenticated' && user) {
    return <Redirect href={user.role === 'LANDLORD' ? '/landlord' : '/tenant'} />;
  }

  return <Redirect href="/role" />;
}
