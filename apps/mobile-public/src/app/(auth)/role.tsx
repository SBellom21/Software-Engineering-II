import { useState } from 'react';
import { PublicRegisterRole } from '@arriendos/api-types';
import { router } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { AppLogo } from '../../components/AppLogo';
import { Button } from '../../components/Button';
import { Screen } from '../../components/Screen';
import { RoleCard } from '../../features/auth/RoleCard';
import { ROLE_INFO } from '../../features/auth/roles';
import { colors } from '../../theme/colors';

const ROLES = [PublicRegisterRole.TENANT, PublicRegisterRole.LANDLORD];

/** BR-02: el rol se elige antes de pedir correo o contraseña (mockup 01). */
export default function RoleScreen() {
  const [role, setRole] = useState<PublicRegisterRole | null>(null);

  const goToRegister = (method: 'email' | 'google') => {
    if (role) router.push({ pathname: '/register', params: { role, method } });
  };

  return (
    <Screen>
      <AppLogo />
      <Text accessibilityRole="header" style={styles.title}>
        ¿Cómo vas a usar la app?
      </Text>
      <Text style={styles.subtitle}>
        Elige un rol para crear tu cuenta. Después puedes agregar el otro como un perfil
        independiente.
      </Text>
      <View accessibilityRole="radiogroup">
        {ROLES.map((option) => (
          <RoleCard
            key={option}
            role={option}
            title={ROLE_INFO[option].choice}
            description={`${ROLE_INFO[option].name} · ${ROLE_INFO[option].description}`}
            selected={role === option}
            onPress={() => setRole(option)}
          />
        ))}
      </View>
      <View style={styles.spacer} />
      <View style={styles.actions}>
        {!role && <Text style={styles.help}>Elige una opción para continuar.</Text>}
        <Button
          title="Continuar con correo"
          disabled={!role}
          onPress={() => goToRegister('email')}
        />
        <Button
          title="Continuar con Google"
          variant="secondary"
          disabled={!role}
          onPress={() => goToRegister('google')}
        />
        <Button
          title="¿Ya tienes cuenta? Inicia sesión"
          variant="link"
          onPress={() => router.push('/login')}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: { marginTop: 28, fontSize: 32, lineHeight: 38, fontWeight: '800', color: colors.text },
  subtitle: {
    marginTop: 12,
    marginBottom: 28,
    fontSize: 16,
    lineHeight: 24,
    color: colors.textMuted,
  },
  spacer: { flex: 1, minHeight: 16 },
  actions: { gap: 12 },
  help: { fontSize: 14, textAlign: 'center', color: colors.textMuted },
});
