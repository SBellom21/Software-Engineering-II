import { useCallback, useEffect, useRef, useState } from 'react';
import { DomainErrorCode } from '@arriendos/api-types';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Button } from '../../components/Button';
import { ErrorBanner } from '../../components/ErrorBanner';
import { Screen } from '../../components/Screen';
import { Icon } from '../../components/Icon';
import { TextField } from '../../components/TextField';
import { register } from '../../features/auth/auth-api';
import { getAuthErrorMessage, isProblem } from '../../features/auth/auth-errors';
import { GoogleAccount, signInWithGoogle } from '../../features/auth/google-sign-in';
import { parseRole, ROLE_INFO } from '../../features/auth/roles';
import {
  formatBirthDate,
  normalizeEmail,
  PASSWORD_MAX,
  PASSWORD_MIN,
  toIsoBirthDate,
  validateBirthDate,
  validateEmail,
  validateFullName,
  validateNewPassword,
} from '../../features/auth/validation';
import { colors } from '../../theme/colors';

const PRIVACY_POLICY_VERSION = 'v1';

export default function RegisterScreen() {
  const params = useLocalSearchParams<{ role?: string; method?: string }>();
  const role = parseRole(params.role);

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [birthDate, setBirthDate] = useState('');
  const [password, setPassword] = useState('');
  const [accepted, setAccepted] = useState(false);
  const [google, setGoogle] = useState<GoogleAccount | null>(null);
  const [submitted, setSubmitted] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const connectGoogle = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const account = await signInWithGoogle();
      if (account) {
        setGoogle(account);
        setEmail(account.email);
        setFullName((current) => current || account.fullName);
      }
    } catch (cause) {
      setError(getAuthErrorMessage(cause));
    } finally {
      setLoading(false);
    }
  }, []);

  const askedGoogle = useRef(false);
  useEffect(() => {
    if (params.method === 'google' && !askedGoogle.current) {
      askedGoogle.current = true;
      void connectGoogle();
    }
  }, [params.method, connectGoogle]);

  if (!role) return <Redirect href="/role" />;

  const errors = {
    fullName: validateFullName(fullName),
    email: validateEmail(email),
    birthDate: validateBirthDate(birthDate),
    password: google ? undefined : validateNewPassword(password),
    accepted: accepted ? undefined : 'Debes aceptar para crear tu cuenta.',
  };
  const shown: Partial<typeof errors> = submitted ? errors : {};

  const submit = async () => {
    setSubmitted(true);
    setError(null);
    const isoBirthDate = toIsoBirthDate(birthDate);
    if (Object.values(errors).some(Boolean) || !isoBirthDate) {
      setError('Revisa los campos marcados.');
      return;
    }

    setLoading(true);
    try {
      await register({
        role,
        fullName: fullName.trim(),
        email: normalizeEmail(email),
        birthDate: isoBirthDate,
        privacyPolicyVersion: PRIVACY_POLICY_VERSION,
        ...(google ? { googleIdToken: google.idToken } : { password }),
      });
      router.replace('/');
    } catch (cause) {
      // El token de Google dura poco: si venció, hay que volver a pedirlo.
      if (isProblem(cause, DomainErrorCode.AUTH_GOOGLE_TOKEN_INVALID)) setGoogle(null);
      setError(getAuthErrorMessage(cause));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Screen>
      <View style={styles.back}>
        <Button
          title="‹ Cambiar rol"
          variant="link"
          disabled={loading}
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/role'))}
        />
      </View>
      <Text accessibilityRole="header" style={styles.title}>
        Crea tu cuenta
      </Text>
      <Text style={styles.subtitle}>Perfil de {ROLE_INFO[role].name.toLowerCase()}</Text>

      <TextField
        label="Nombre completo"
        value={fullName}
        onChangeText={setFullName}
        error={shown.fullName}
        autoComplete="name"
        autoCapitalize="words"
        maxLength={120}
        editable={!loading}
      />
      <TextField
        label="Correo"
        value={email}
        onChangeText={setEmail}
        error={shown.email}
        hint={google ? 'Es el correo de tu cuenta de Google.' : undefined}
        placeholder="nombre@correo.com"
        autoComplete="email"
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="email-address"
        editable={!loading && !google}
      />
      <TextField
        label="Fecha de nacimiento"
        value={birthDate}
        onChangeText={(value) => setBirthDate(formatBirthDate(value))}
        error={shown.birthDate}
        hint="Debes tener al menos 18 años."
        placeholder="DD/MM/AAAA"
        keyboardType="number-pad"
        maxLength={10}
        editable={!loading}
      />
      {!google && (
        <TextField
          label="Contraseña"
          value={password}
          onChangeText={setPassword}
          error={shown.password}
          hint={`Mínimo ${PASSWORD_MIN} caracteres.`}
          password
          autoComplete="new-password"
          autoCapitalize="none"
          autoCorrect={false}
          maxLength={PASSWORD_MAX}
          editable={!loading}
        />
      )}

      <Pressable
        accessibilityRole="checkbox"
        accessibilityLabel="Acepto el tratamiento de mis datos personales, Ley 1581 de 2012"
        accessibilityState={{ checked: accepted, disabled: loading }}
        disabled={loading}
        onPress={() => setAccepted(!accepted)}
        style={styles.consent}
      >
        <View style={[styles.checkbox, accepted && styles.checkboxOn]}>
          {accepted && <Icon name="check" color={colors.onPrimary} size={16} strokeWidth={3} />}
        </View>
        <Text style={styles.consentText}>
          Acepto el tratamiento de mis datos personales (Ley 1581 de 2012).
        </Text>
      </Pressable>
      {shown.accepted && <Text style={styles.consentError}>{shown.accepted}</Text>}

      <View style={styles.spacer} />
      <ErrorBanner message={error} />
      <View style={styles.actions}>
        <Button title="Crear cuenta" onPress={() => void submit()} loading={loading} />
        {!google && (
          <Button
            title="Continuar con Google"
            variant="secondary"
            disabled={loading}
            onPress={() => void connectGoogle()}
          />
        )}
        <Button
          title="¿Ya tienes cuenta? Inicia sesión"
          variant="link"
          disabled={loading}
          onPress={() => router.push('/login')}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  back: { alignSelf: 'flex-start', marginLeft: -16, marginTop: -16 },
  title: { marginTop: 4, fontSize: 30, fontWeight: '800', color: colors.text },
  subtitle: { marginTop: 6, marginBottom: 24, fontSize: 16, color: colors.textMuted },
  consent: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48 },
  checkbox: {
    width: 26,
    height: 26,
    borderRadius: 8,
    borderWidth: 2,
    borderColor: colors.inputBorder,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
  },
  checkboxOn: { borderColor: colors.primary, backgroundColor: colors.primary },
  consentText: { flex: 1, fontSize: 15, lineHeight: 21, color: colors.text },
  consentError: { marginTop: 4, fontSize: 14, color: colors.danger },
  spacer: { flex: 1, minHeight: 24 },
  actions: { gap: 12 },
});
