import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
} from 'react-native';
import { PublicRegisterRole, RegisterSchema } from '@arriendos/api-types';
import { GoogleAuthButton, GoogleTokenResult } from '../../components/GoogleAuthButton';
import { useAuth } from '../../context/AuthContext';
import { ApiProblemError } from '../../services/api-client';
import { registerUser } from '../../services/auth.service';

export default function RegisterScreen() {
  const router = useRouter();
  const { setUser } = useAuth();
  const params = useLocalSearchParams<{ role?: string }>();
  const role =
    params.role === PublicRegisterRole.LANDLORD
      ? PublicRegisterRole.LANDLORD
      : PublicRegisterRole.TENANT;

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [birthDate, setBirthDate] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);

  const handleRegister = async () => {
    const parsed = RegisterSchema.safeParse({
      role,
      fullName: fullName.trim(),
      email: email.trim(),
      birthDate: birthDate.trim(),
      password,
      privacyPolicyVersion: 'v1.0',
    });

    if (!parsed.success) {
      Alert.alert('Revisa tus datos', parsed.error.issues[0]?.message ?? 'Datos inválidos');
      return;
    }

    setLoading(true);
    try {
      const res = await registerUser(parsed.data);
      setUser(res.user);
      if (res.user.role === PublicRegisterRole.TENANT) {
        router.replace('/(tenant)/onboarding');
      } else {
        router.replace('/(landlord)/properties');
      }
    } catch (err) {
      const msg =
        err instanceof ApiProblemError ? err.problem.detail : 'No se pudo completar el registro.';
      Alert.alert('Error al registrarse', msg);
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleRegister = async (google: GoogleTokenResult) => {
    const parsed = RegisterSchema.safeParse({
      role,
      fullName: (fullName.trim() || google.fullName).slice(0, 120),
      email: google.email,
      birthDate: birthDate.trim(),
      googleIdToken: google.idToken,
      privacyPolicyVersion: 'v1.0',
    });

    if (!parsed.success) {
      Alert.alert(
        'Completa tu fecha de nacimiento',
        'Ingresa primero tu fecha de nacimiento (YYYY-MM-DD, +18 años) antes de registrarte con Google.',
      );
      return;
    }

    setLoading(true);
    try {
      const res = await registerUser(parsed.data);
      setUser(res.user);
      if (res.user.role === PublicRegisterRole.TENANT) {
        router.replace('/(tenant)/onboarding');
      } else {
        router.replace('/(landlord)/properties');
      }
    } catch (err) {
      const msg =
        err instanceof ApiProblemError ? err.problem.detail : 'No se pudo registrar con Google.';
      Alert.alert('Registro con Google', msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Text style={styles.eyebrow}>
        REGISTRO · {role === PublicRegisterRole.TENANT ? 'INQUILINO' : 'ARRENDADOR'}
      </Text>
      <Text style={styles.title}>Crea tu cuenta</Text>

      <Text style={styles.label}>Nombre completo</Text>
      <TextInput
        style={styles.input}
        value={fullName}
        onChangeText={setFullName}
        placeholder="Ej. Ana María Gómez"
      />

      <Text style={styles.label}>Correo electrónico</Text>
      <TextInput
        style={styles.input}
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        keyboardType="email-address"
        placeholder="correo@ejemplo.com"
      />

      <Text style={styles.label}>Fecha de nacimiento (YYYY-MM-DD, +18 años)</Text>
      <TextInput
        style={styles.input}
        value={birthDate}
        onChangeText={setBirthDate}
        placeholder="1998-05-20"
      />

      <Text style={styles.label}>Contraseña (mínimo 8 caracteres)</Text>
      <TextInput
        style={styles.input}
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        placeholder="••••••••"
      />

      <Pressable style={styles.btn} onPress={handleRegister} disabled={loading}>
        {loading ? (
          <ActivityIndicator color="#F4EFE6" />
        ) : (
          <Text style={styles.btnText}>Aceptar política v1.0 y crear cuenta</Text>
        )}
      </Pressable>

      <GoogleAuthButton
        label="Registrarse con Google"
        disabled={loading}
        onSuccess={handleGoogleRegister}
      />

      <Pressable onPress={() => router.back()} style={styles.linkBtn}>
        <Text style={styles.linkText}>Cambiar rol</Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flexGrow: 1, backgroundColor: '#F4EFE6', padding: 24, justifyContent: 'center' },
  eyebrow: { fontSize: 12, fontWeight: '700', color: '#B85A2A', marginBottom: 4 },
  title: { fontSize: 24, fontWeight: '800', color: '#18272D', marginBottom: 20 },
  label: { fontSize: 13, fontWeight: '600', color: '#18272D', marginBottom: 6 },
  input: {
    backgroundColor: '#FBF8F3',
    borderWidth: 1,
    borderColor: '#D9D2C5',
    borderRadius: 10,
    padding: 12,
    marginBottom: 14,
    fontSize: 15,
  },
  btn: {
    backgroundColor: '#18272D',
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 6,
  },
  btnText: { color: '#F4EFE6', fontSize: 15, fontWeight: '700' },
  linkBtn: { marginTop: 16, alignItems: 'center' },
  linkText: { color: '#B85A2A', fontWeight: '600' },
});
