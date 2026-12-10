import { useCallback, useEffect, useState } from 'react';
import { Redirect } from 'expo-router';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { Button } from '../components/Button';
import { ErrorBanner } from '../components/ErrorBanner';
import { getCurrentUser, logout, PublicUser } from '../features/auth/auth-api';
import { getAuthErrorMessage } from '../features/auth/auth-errors';
import { parseRole, ROLE_INFO } from '../features/auth/roles';
import { ApiProblemError } from '../services/api-client';
import { clearSessionTokens, getAccessToken } from '../services/token-storage';
import { colors } from '../theme/colors';

type Session =
  | { status: 'loading' }
  | { status: 'guest' }
  | { status: 'error'; message: string }
  | { status: 'ready'; user: PublicUser };

/** Puerta de entrada: sin sesión va a (auth); con sesión muestra un inicio provisional. */
export default function IndexScreen() {
  const [session, setSession] = useState<Session>({ status: 'loading' });

  const load = useCallback(async () => {
    setSession({ status: 'loading' });
    try {
      if (!(await getAccessToken())) {
        setSession({ status: 'guest' });
        return;
      }
      setSession({ status: 'ready', user: await getCurrentUser() });
    } catch (cause) {
      // 401/403/404: sesión vencida, cuenta suspendida o eliminada.
      if (cause instanceof ApiProblemError && [401, 403, 404].includes(cause.problem.status)) {
        await clearSessionTokens();
        setSession({ status: 'guest' });
      } else {
        setSession({ status: 'error', message: getAuthErrorMessage(cause) });
      }
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const signOut = async () => {
    setSession({ status: 'loading' });
    await logout();
    setSession({ status: 'guest' });
  };

  if (session.status === 'guest') return <Redirect href="/role" />;

  if (session.status === 'loading') {
    return (
      <View style={styles.container}>
        <ActivityIndicator size="large" color={colors.primary} accessibilityLabel="Cargando" />
      </View>
    );
  }

  if (session.status === 'error') {
    return (
      <View style={styles.container}>
        <ErrorBanner message={session.message} />
        <Button title="Reintentar" onPress={() => void load()} />
      </View>
    );
  }

  // TODO(R1): reemplazar por la navegación a (tenant)/onboarding y (landlord)/properties.
  const role = parseRole(session.user.role);
  return (
    <View style={styles.container}>
      <Text accessibilityRole="header" style={styles.title}>
        ¡Hola, {session.user.fullName}!
      </Text>
      <Text style={styles.subtitle}>
        Entraste como {role ? ROLE_INFO[role].name.toLowerCase() : session.user.role}.
      </Text>
      <Button title="Cerrar sesión" variant="secondary" onPress={() => void signOut()} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
    padding: 24,
    backgroundColor: colors.background,
  },
  title: { fontSize: 26, fontWeight: '800', textAlign: 'center', color: colors.text },
  subtitle: {
    marginTop: 8,
    marginBottom: 28,
    fontSize: 16,
    textAlign: 'center',
    color: colors.textMuted,
  },
});
