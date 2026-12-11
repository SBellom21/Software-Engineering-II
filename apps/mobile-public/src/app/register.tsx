import { PublicRegisterRole, RegisterSchema } from '@arriendos/api-types';
import { Ionicons } from '@expo/vector-icons';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Button } from '../components/Button';
import { Checkbox } from '../components/Checkbox';
import { DateInput } from '../components/DateInput';
import { Input } from '../components/Input';
import { Screen } from '../components/Screen';
import { TextLink } from '../components/TextLink';
import { useAuth } from '../services/auth-context';
import { ApiError, errorMessage, serverFieldFor, zodFieldErrors } from '../services/errors';
import { colors, font, radius, space } from '../theme';
import { isAdult } from '../utils/date';

/** Versión de la política de privacidad aceptada en este prototipo. */
const PRIVACY_POLICY_VERSION = '2026-01';

function parseRole(value: string | string[] | undefined): PublicRegisterRole | null {
  const role = Array.isArray(value) ? value[0] : value;
  return role === PublicRegisterRole.TENANT || role === PublicRegisterRole.LANDLORD
    ? role
    : null;
}

/** Esquemas por campo para validar al perder el foco. */
const FIELD_SCHEMAS = {
  fullName: RegisterSchema.pick({ fullName: true }),
  email: RegisterSchema.pick({ email: true }),
  password: RegisterSchema.pick({ password: true }),
};

type FieldKey = keyof typeof FIELD_SCHEMAS;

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
    // La puerta de / decide entre home y cuestionario (BR-19).
    return <Redirect href="/" />;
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
    const value =
      field === 'fullName' ? fullName.trim() : field === 'email' ? email.trim().toLowerCase() : password;
    const parsed = FIELD_SCHEMAS[field].safeParse({ [field]: value });
    setFieldError(field, parsed.success ? undefined : zodFieldErrors(parsed.error)[field]);
  };

  const onSubmit = async () => {
    setFormError(null);

    if (!accepted) {
      setFieldError('privacy', 'Debes aceptar la política de privacidad.');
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
    if (!isAdult(parsed.data.birthDate)) {
      setFieldError('birthDate', 'Debes ser mayor de edad (18 años o más) para registrarte.');
      return;
    }

    setFieldErrors({});
    setSubmitting(true);
    try {
      await register(parsed.data);
      router.replace({ pathname: '/login', params: { role, registered: '1' } });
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

  return (
    <Screen
      title={role === PublicRegisterRole.TENANT ? 'Crear cuenta de inquilino' : 'Crear cuenta de arrendador'}
      subtitle={registered === '1' ? 'Cuenta creada. Ahora inicia sesión.' : 'Tus datos se guardan con tu rol seleccionado.'}
      scroll
      inlineFooter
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
          <Ionicons name="alert-circle" size={18} color={colors.danger} />
          <Text style={styles.formErrorText}>{formError}</Text>
        </View>
      ) : null}

      <Input
        label="Nombre completo"
        value={fullName}
        onChangeText={(text) => {
          setFullName(text);
          setFieldError('fullName');
        }}
        onBlur={() => validateField('fullName')}
        error={fieldErrors.fullName}
        autoCapitalize="words"
        autoComplete="name"
        textContentType="name"
        placeholder="Tu nombre y apellido"
      />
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
      <DateInput
        label="Fecha de nacimiento"
        value={birthDate}
        onChange={(iso) => {
          setBirthDate(iso);
          setFieldError('birthDate');
        }}
        onBlur={() => setFieldError('birthDate', birthDate ? undefined : 'Este campo es obligatorio.')}
        error={fieldErrors.birthDate}
        hint="Usa el formato DD/MM/AAAA"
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
        autoComplete="new-password"
        textContentType="newPassword"
        placeholder="Mínimo 8 caracteres"
      />

      <View style={styles.privacy}>
        <Checkbox
          label="Acepto la política de privacidad"
          checked={accepted}
          onChange={(next) => {
            setAccepted(next);
            setFieldError('privacy');
          }}
          error={fieldErrors.privacy}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  privacy: {
    width: '100%',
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
