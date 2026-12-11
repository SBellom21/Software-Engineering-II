import { PublicRegisterRole, LoginSchema } from '@arriendos/api-types';
import { Ionicons } from '@expo/vector-icons';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Button } from '../components/Button';
import { Input } from '../components/Input';
import { NeuSurface } from '../components/NeuSurface';
import { Screen } from '../components/Screen';
import { TextLink } from '../components/TextLink';
import { useAuth } from '../services/auth-context';
import { ApiError, errorMessage, serverFieldFor, zodFieldErrors } from '../services/errors';
import { colors, font, radius, space } from '../theme';

function roleFromParam(value: string | string[] | undefined): PublicRegisterRole {
  const role = Array.isArray(value) ? value[0] : value;
  return role === PublicRegisterRole.LANDLORD ? PublicRegisterRole.LANDLORD : PublicRegisterRole.TENANT;
}

/** Esquemas por campo para validar al perder el foco. */
const FIELD_SCHEMAS = {
  email: LoginSchema.pick({ email: true }),
  password: LoginSchema.pick({ password: true }),
};

type FieldKey = keyof typeof FIELD_SCHEMAS;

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

  const setFieldError = (field: string, message?: string) => {
    setFieldErrors((current) => {
      const next = { ...current };
      if (message) {
        next[field] = message;
      } else {
        delete next[field];
      }
      return next;
    });
  };

  /** Valida un campo al perder el foco (misma regla que en el envío). */
  const validateField = (field: FieldKey) => {
    const value = field === 'email' ? email.trim().toLowerCase() : password;
    const parsed = FIELD_SCHEMAS[field].safeParse({ [field]: value });
    setFieldError(field, parsed.success ? undefined : zodFieldErrors(parsed.error)[field]);
  };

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
      if (error instanceof ApiError) {
        const field = serverFieldFor(error.code);
        if (field) {
          setFieldError(field, error.message);
        } else {
          setFormError(error.message);
        }
      } else {
        setFormError(errorMessage(undefined));
      }
    } finally {
      setSubmitting(false);
    }
  };

  const roleLabel = (option: PublicRegisterRole) =>
    option === PublicRegisterRole.TENANT ? 'Inquilino' : 'Arrendador';

  return (
    <Screen
      title="Iniciar sesión"
      subtitle={
        params.registered === '1'
          ? 'Tu cuenta está lista. Ingresa con tu correo y contraseña.'
          : 'Las cuentas de inquilino y arrendador son independientes.'
      }
      scroll
      inlineFooter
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
          <Ionicons name="alert-circle" size={18} color={colors.danger} />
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
              accessibilityLabel={roleLabel(option)}
              accessibilityState={{ selected: active }}
              onPress={() => setSelectedRole(option)}
              style={({ pressed }) => [styles.rolePress, pressed ? styles.rolePressed : null]}
            >
              {({ pressed }) => (
                <NeuSurface
                  variant={active || pressed ? 'pressed' : 'raised'}
                  radius={radius.pill}
                  border={active ? { width: 2, color: colors.secondary } : undefined}
                  style={styles.roleChip}
                >
                  {active ? (
                    <Ionicons name="checkmark" size={16} color={colors.secondary} />
                  ) : null}
                  <Text style={[styles.roleText, active ? styles.roleTextOn : null]}>
                    {roleLabel(option)}
                  </Text>
                </NeuSurface>
              )}
            </Pressable>
          );
        })}
      </View>

      <Input
        label="Correo electrónico"
        value={email}
        onChangeText={(text) => {
          setEmail(text);
          setFieldError('email');
        }}
        onBlur={() => validateField('email')}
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
        onChangeText={(text) => {
          setPassword(text);
          setFieldError('password');
        }}
        onBlur={() => validateField('password')}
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
  rolePress: {
    flex: 1,
  },
  rolePressed: {
    opacity: 0.95,
  },
  roleChip: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.xs,
    paddingHorizontal: space.sm,
  },
  roleText: {
    fontSize: font.body,
    fontWeight: font.weights.semibold,
    color: colors.text,
  },
  roleTextOn: {
    color: colors.secondary,
  },
  formError: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: space.sm,
    backgroundColor: colors.bg,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.danger,
    padding: space.sm + 4,
  },
  formErrorText: {
    flex: 1,
    fontSize: font.small,
    fontWeight: font.weights.regular,
    color: colors.danger,
  },
});
