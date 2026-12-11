import { PublicRegisterRole, RegisterSchema } from '@arriendos/api-types';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Button } from '../components/Button';
import { Input } from '../components/Input';
import { Screen } from '../components/Screen';
import { TextLink } from '../components/TextLink';
import { useAuth } from '../services/auth-context';
import { ApiError, errorMessage, zodFieldErrors } from '../services/errors';
import { colors, font, space } from '../theme';

/** Versión de la política de privacidad aceptada en este prototipo. */
const PRIVACY_POLICY_VERSION = '2026-01';

function parseRole(value: string | string[] | undefined): PublicRegisterRole | null {
  const role = Array.isArray(value) ? value[0] : value;
  return role === PublicRegisterRole.TENANT || role === PublicRegisterRole.LANDLORD
    ? role
    : null;
}

/** BR-27: misma regla que el backend (>= 18 años, en UTC). */
function isAtLeast18(birthDate: string): boolean {
  const birth = new Date(`${birthDate}T00:00:00Z`);
  if (Number.isNaN(birth.getTime())) {
    return false;
  }
  const today = new Date();
  let age = today.getUTCFullYear() - birth.getUTCFullYear();
  const monthDiff = today.getUTCMonth() - birth.getUTCMonth();
  if (monthDiff < 0 || (monthDiff === 0 && today.getUTCDate() < birth.getUTCDate())) {
    age -= 1;
  }
  return age >= 18;
}

export default function RegisterScreen() {
  const { role: roleParam, registered } = useLocalSearchParams<{ role?: string; registered?: string }>();
  const role = parseRole(roleParam);
  const { status, user, register } = useAuth();

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [birthDate, setBirthDate] = useState('');
  const [password, setPassword] = useState('');
  const [accepted, setAccepted] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (!role) {
    return <Redirect href="/role" />;
  }
  if (status === 'loading') {
    return null;
  }
  if (status === 'authenticated' && user) {
    return <Redirect href={user.role === 'LANDLORD' ? '/landlord' : '/tenant'} />;
  }

  const onSubmit = async () => {
    setFormError(null);

    if (!accepted) {
      setFieldErrors({ privacy: 'Debes aceptar la política de privacidad.' });
      return;
    }

    const candidate = {
      role,
      fullName: fullName.trim(),
      email: email.trim().toLowerCase(),
      birthDate: birthDate.trim(),
      password,
      privacyPolicyVersion: PRIVACY_POLICY_VERSION,
    };
    const parsed = RegisterSchema.safeParse(candidate);
    if (!parsed.success) {
      setFieldErrors(zodFieldErrors(parsed.error));
      return;
    }
    if (!isAtLeast18(parsed.data.birthDate)) {
      setFieldErrors({
        birthDate: 'Debes ser mayor de edad (18 años o más) para registrarte.',
      });
      return;
    }

    setFieldErrors({});
    setSubmitting(true);
    try {
      await register(parsed.data);
      router.replace({ pathname: '/login', params: { role, registered: '1' } });
    } catch (error) {
      setFormError(error instanceof ApiError ? error.message : errorMessage(undefined));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Screen
      title={role === PublicRegisterRole.TENANT ? 'Crear cuenta de inquilino' : 'Crear cuenta de arrendador'}
      subtitle={registered === '1' ? 'Cuenta creada. Ahora inicia sesión.' : 'Tus datos se guardan con tu rol seleccionado.'}
      scroll
      footer={
        <>
          <Button label="Crear cuenta" onPress={onSubmit} loading={submitting} />
          <TextLink
            label="¿Ya tienes cuenta? Inicia sesión"
            onPress={() => router.replace({ pathname: '/login', params: { role } })}
          />
        </>
      }
    >
      {formError ? (
        <View accessibilityLiveRegion="polite" style={styles.formError}>
          <Text style={styles.formErrorText}>{formError}</Text>
        </View>
      ) : null}

      <Input
        label="Nombre completo"
        value={fullName}
        onChangeText={setFullName}
        error={fieldErrors.fullName}
        autoCapitalize="words"
        autoComplete="name"
        textContentType="name"
        placeholder="Tu nombre y apellido"
      />
      <Input
        label="Correo electrónico"
        value={email}
        onChangeText={setEmail}
        error={fieldErrors.email}
        keyboardType="email-address"
        autoCapitalize="none"
        autoComplete="email"
        textContentType="emailAddress"
        placeholder="tu@correo.com"
      />
      <Input
        label="Fecha de nacimiento"
        value={birthDate}
        onChangeText={setBirthDate}
        error={fieldErrors.birthDate}
        hint="Formato año, mes y día: AAAA-MM-DD"
        keyboardType="numbers-and-punctuation"
        autoCapitalize="none"
        placeholder="AAAA-MM-DD"
      />
      <Input
        label="Contraseña"
        value={password}
        onChangeText={setPassword}
        error={fieldErrors.password}
        secureTextEntry
        autoComplete="new-password"
        textContentType="newPassword"
        placeholder="Mínimo 8 caracteres"
      />

      <Pressable
        accessibilityRole="checkbox"
        accessibilityLabel="Acepto la política de privacidad"
        accessibilityState={{ checked: accepted }}
        onPress={() => {
          setAccepted((current) => !current);
          setFieldErrors((current) => ({ ...current, privacy: '' }));
        }}
        style={styles.checkboxRow}
      >
        <View style={[styles.checkbox, accepted ? styles.checkboxOn : null]} />
        <Text style={styles.checkboxLabel}>Acepto la política de privacidad</Text>
      </Pressable>
      {fieldErrors.privacy ? (
        <Text accessibilityLiveRegion="polite" style={styles.errorText}>
          {fieldErrors.privacy}
        </Text>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  checkboxRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    minHeight: 44,
  },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: colors.shadowDark,
    backgroundColor: colors.surface,
  },
  checkboxOn: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  checkboxLabel: {
    fontSize: font.body,
    fontWeight: font.weights.regular,
    color: colors.text,
    flex: 1,
  },
  formError: {
    backgroundColor: colors.bg,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.danger,
    padding: space.sm + 4,
  },
  formErrorText: {
    fontSize: font.small,
    fontWeight: font.weights.regular,
    color: colors.danger,
  },
  errorText: {
    fontSize: font.small,
    fontWeight: font.weights.regular,
    color: colors.danger,
  },
});
