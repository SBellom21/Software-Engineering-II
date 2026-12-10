import { useState } from 'react';
import { DomainErrorCode, LoginDto, PublicRegisterRole } from '@arriendos/api-types';
import { router } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { AppLogo } from '../../components/AppLogo';
import { Button } from '../../components/Button';
import { ErrorBanner } from '../../components/ErrorBanner';
import { Screen } from '../../components/Screen';
import { TextField } from '../../components/TextField';
import { AccountSelectionResponse, login, selectRole } from '../../features/auth/auth-api';
import { getAuthErrorMessage, isProblem } from '../../features/auth/auth-errors';
import { signInWithGoogle } from '../../features/auth/google-sign-in';
import { ProfileSelectorModal } from '../../features/auth/ProfileSelectorModal';
import { normalizeEmail, validateEmail } from '../../features/auth/validation';
import { colors } from '../../theme/colors';

export default function LoginScreen() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selection, setSelection] = useState<AccountSelectionResponse | null>(null);

  const emailError = validateEmail(email);
  const passwordError = password ? undefined : 'Escribe tu contraseña.';

  const run = async (action: () => Promise<void>) => {
    setLoading(true);
    setError(null);
    try {
      await action();
    } catch (cause) {
      // La selección dura 120 s: si venció, se cierra el modal y hay que ingresar de nuevo.
      if (isProblem(cause, DomainErrorCode.AUTH_SELECTION_TOKEN_INVALID)) setSelection(null);
      setError(getAuthErrorMessage(cause));
    } finally {
      setLoading(false);
    }
  };

  const enter = async (dto: LoginDto) => {
    const response = await login(dto);
    if (response.status === 'AUTHENTICATED') router.replace('/');
    else setSelection(response);
  };

  const submit = () => {
    setSubmitted(true);
    if (emailError || passwordError) return;
    void run(() => enter({ email: normalizeEmail(email), password }));
  };

  const submitGoogle = () =>
    void run(async () => {
      const account = await signInWithGoogle();
      if (account) {
        await enter({ email: normalizeEmail(account.email), googleIdToken: account.idToken });
      }
    });

  const choose = (role: PublicRegisterRole) =>
    void run(async () => {
      if (!selection) return;
      await selectRole({ selectionToken: selection.selectionToken, role });
      setSelection(null);
      router.replace('/');
    });

  return (
    <Screen>
      <AppLogo />
      <Text accessibilityRole="header" style={styles.title}>
        Inicia sesión
      </Text>
      <Text style={styles.subtitle}>Qué bueno verte de nuevo.</Text>

      <TextField
        label="Correo"
        value={email}
        onChangeText={setEmail}
        error={submitted ? emailError : undefined}
        placeholder="nombre@correo.com"
        autoComplete="email"
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="email-address"
        editable={!loading}
      />
      <TextField
        label="Contraseña"
        value={password}
        onChangeText={setPassword}
        error={submitted ? passwordError : undefined}
        password
        autoComplete="current-password"
        autoCapitalize="none"
        autoCorrect={false}
        editable={!loading}
        onSubmitEditing={submit}
      />
      <ErrorBanner message={selection ? null : error} />

      <View style={styles.spacer} />
      <View style={styles.actions}>
        <Button title="Iniciar sesión" onPress={submit} loading={loading && !selection} />
        <Button
          title="Continuar con Google"
          variant="secondary"
          disabled={loading}
          onPress={submitGoogle}
        />
        <Button
          title="¿No tienes cuenta? Regístrate"
          variant="link"
          disabled={loading}
          onPress={() => router.navigate('/role')}
        />
      </View>

      <ProfileSelectorModal
        selection={selection}
        loading={loading}
        error={error}
        onSelect={choose}
        onCancel={() => {
          setSelection(null);
          setError(null);
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: { marginTop: 28, fontSize: 32, fontWeight: '800', color: colors.text },
  subtitle: { marginTop: 8, marginBottom: 28, fontSize: 16, color: colors.textMuted },
  spacer: { flex: 1, minHeight: 24 },
  actions: { gap: 12 },
});
