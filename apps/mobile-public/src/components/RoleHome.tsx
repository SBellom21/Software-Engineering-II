import { UserRole } from '@arriendos/api-types';
import { Ionicons } from '@expo/vector-icons';
import { Redirect, router } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { Button } from './Button';
import { LoadingScreen } from './LoadingScreen';
import { NeuSurface } from './NeuSurface';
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
    // Vuelve a la puerta / para que aplique el filtro del cuestionario (BR-19).
    return <Redirect href="/" />;
  }

  const onLogout = async () => {
    await logout();
    router.replace('/');
  };

  const isLandlord = role === UserRole.LANDLORD;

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
      <View style={styles.fill}>
        <NeuSurface variant="raised" radius={radius.lg} style={styles.card}>
          <NeuSurface variant="raised" radius={radius.pill} style={styles.iconBubble}>
            <Ionicons
              name={isLandlord ? 'home' : 'person'}
              size={28}
              color={colors.secondary}
            />
          </NeuSurface>
          <Text style={styles.cardText}>
            Próximamente: aquí aparecerá tu contenido.
          </Text>
        </NeuSurface>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  fill: {
    flex: 1,
    justifyContent: 'center',
  },
  card: {
    padding: space.lg,
    gap: space.md,
    alignItems: 'center',
  },
  iconBubble: {
    width: 64,
    height: 64,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardText: {
    fontSize: font.body,
    fontWeight: font.weights.regular,
    color: colors.textMuted,
    textAlign: 'center',
  },
});
