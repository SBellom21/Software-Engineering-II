import { UserRole } from '@arriendos/api-types';
import { Redirect, router } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { Button } from './Button';
import { LoadingScreen } from './LoadingScreen';
import { Screen } from './Screen';
import { useAuth } from '../services/auth-context';
import { colors, font, radius, space } from '../theme';

interface RoleHomeProps {
  /** Rol que esta pantalla representa (TENANT o LANDLORD). */
  role: string;
  title: string;
  description: string;
}

/**
 * Pantalla de inicio por rol. Guard: sin sesión → /; rol distinto → la home
 * que corresponde. El contenido queda vacío a propósito (prototipo).
 */
export function RoleHome({ role, title, description }: RoleHomeProps) {
  const { status, user, logout } = useAuth();

  if (status === 'loading') {
    return <LoadingScreen />;
  }
  if (status === 'anonymous' || !user) {
    return <Redirect href="/" />;
  }
  if (user.role !== role) {
    return <Redirect href={user.role === UserRole.LANDLORD ? '/landlord' : '/tenant'} />;
  }

  const onLogout = async () => {
    await logout();
    router.replace('/');
  };

  return (
    <Screen
      title={title}
      subtitle={description}
      footer={
        <Button
          label="Cerrar sesión"
          variant="secondary"
          accessibilityHint="Cierra la sesión y vuelve a elegir rol"
          onPress={onLogout}
        />
      }
    >
      <View style={styles.placeholder}>
        <Text style={styles.placeholderText}>
          Próximamente: aquí aparecerá tu contenido.
        </Text>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  placeholder: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.shadowDark,
    backgroundColor: colors.surface,
    padding: space.lg,
    minHeight: 160,
  },
  placeholderText: {
    fontSize: font.body,
    fontWeight: font.weights.regular,
    color: colors.textMuted,
    textAlign: 'center',
  },
});
