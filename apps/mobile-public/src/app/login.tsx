import { PublicRegisterRole, LoginSchema } from '@arriendos/api-types';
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

function roleFromParam(value: string | string[] | undefined): PublicRegisterRole {
  const role = Array.isArray(value) ? value[0] : value;
  return role === PublicRegisterRole.LANDLORD ? PublicRegisterRole.LANDLORD : PublicRegisterRole.TENANT;
}

export default function LoginScreen() {
  const params = useLocalSearchParams<{ role?: string; registered?: string }>();
  const { status, user, login } = useAuth();

  const [selectedRole, setSelectedRole] = useState<PublicRegisterRole | null>(null);
  const role = selectedRole ?? roleFromParam(params.role);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (status === 'loading') {
    return null;
  }
  if (status === 'authenticated' && user) {
    return <Redirect href={user.role === 'LANDLORD' ? '/landlord' : '/tenant'} />;
  }

  const onSubmit = async () => {
    setFormError(null);
    const parsed = LoginSchema.safeParse({
      role,
      email: email.trim().toLowerCase(),
      password,
    });
    if (!parsed.success) {
      setFieldErrors(zodFieldErrors(parsed.error));
      return;
    }

    setFieldErrors({});
    setSubmitting(true);
    try {
      await login(parsed.data);
      router.replace(role === PublicRegisterRole.LANDLORD ? '/landlord' : '/tenant');
    } catch (error) {
      setFormError(error instanceof ApiError ? error.message : errorMessage(undefined));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Screen
      title="Iniciar sesión"
      subtitle={
        params.registered === '1'
          ? 'Tu cuenta está lista. Ingresa con tu correo y contraseña.'
          : 'Las cuentas de inquilino y arrendador son independientes.'
      }
      scroll
      footer={
        <>
          <Button label="Ingresar" onPress={onSubmit} loading={submitting} />
          <TextLink
            label="¿No tienes cuenta? Regístrate"
            onPress={() => router.replace('/role')}
          />
        </>
      }
    >
      {formError ? (
        <View accessibilityLiveRegion="polite" style={styles.formError}>
          <Text style={styles.formErrorText}>{formError}</Text>
        </View>
      ) : null}

      <View accessibilityLabel="Rol de la cuenta" style={styles.roles}>
        {([PublicRegisterRole.TENANT, PublicRegisterRole.LANDLORD] as const).map((option) => {
          const active = role === option;
          return (
            <Pressable
              key={option}
              accessibilityRole="button"
              accessibilityLabel={option === PublicRegisterRole.TENANT ? 'Inquilino' : 'Arrendador'}
              accessibilityState={{ selected: active }}
              onPress={() => setSelectedRole(option)}
              style={[styles.roleButton, active ? styles.roleButtonOn : null]}
            >
              <Text style={[styles.roleText, active ? styles.roleTextOn : null]}>
                {option === PublicRegisterRole.TENANT ? 'Inquilino' : 'Arrendador'}
              </Text>
            </Pressable>
          );
        })}
      </View>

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
        label="Contraseña"
        value={password}
        onChangeText={setPassword}
        error={fieldErrors.password}
        secureTextEntry
        autoComplete="password"
        textContentType="password"
        placeholder="Tu contraseña"
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  roles: {
    flexDirection: 'row',
    gap: space.sm,
  },
  roleButton: {
    flex: 1,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.shadowDark,
    backgroundColor: colors.surface,
  },
  roleButtonOn: {
    borderColor: colors.primary,
    backgroundColor: colors.primary,
  },
  roleText: {
    fontSize: font.body,
    fontWeight: font.weights.semibold,
    color: colors.text,
  },
  roleTextOn: {
    color: '#FFFFFF',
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
});
