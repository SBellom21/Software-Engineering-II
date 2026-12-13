import { useRouter } from 'expo-router';
import { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { LoginSchema, PublicRegisterRole } from '@arriendos/api-types';
import { GoogleAuthButton, GoogleTokenResult } from '../../components/GoogleAuthButton';
import { useAuth } from '../../context/AuthContext';
import { ApiProblemError } from '../../services/api-client';
import {
  AccountSelectionResponse,
  loginUser,
  PublicUser,
  selectLoginRole,
} from '../../services/auth.service';

export default function LoginScreen() {
  const router = useRouter();
  const { setUser } = useAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [selection, setSelection] = useState<AccountSelectionResponse | null>(null);

  const navigateByRole = (user: PublicUser) => {
    if (user.role === PublicRegisterRole.TENANT) {
      router.replace(user.profileScore === null ? '/(tenant)/onboarding' : '/(tenant)/search');
    } else {
      router.replace('/(landlord)/properties');
    }
  };

  const handleLogin = async () => {
    const parsed = LoginSchema.safeParse({ email: email.trim(), password });
    if (!parsed.success || !password) {
      Alert.alert('Datos incompletos', 'Ingresa correo válido y contraseña.');
      return;
    }

    setLoading(true);
    try {
      const res = await loginUser(parsed.data);
      if (res.status === 'AUTHENTICATED') {
        setUser(res.user);
        navigateByRole(res.user);
      } else {
        setSelection(res);
      }
    } catch (err) {
      const msg =
        err instanceof ApiProblemError ? err.problem.detail : 'Credenciales incorrectas.';
      Alert.alert('Error de ingreso', msg);
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleLogin = async (google: GoogleTokenResult) => {
    setLoading(true);
    try {
      const res = await loginUser({
        email: google.email || 'google@oauth.local',
        googleIdToken: google.idToken,
      });
      if (res.status === 'AUTHENTICATED') {
        setUser(res.user);
        navigateByRole(res.user);
      } else {
        setSelection(res);
      }
    } catch (err) {
      const msg =
        err instanceof ApiProblemError ? err.problem.detail : 'No se pudo ingresar con Google.';
      Alert.alert('Google Sign-In', msg);
    } finally {
      setLoading(false);
    }
  };

  const handleSelectRole = async (role: PublicRegisterRole) => {
    if (!selection) return;
    setLoading(true);
    try {
      const res = await selectLoginRole({ selectionToken: selection.selectionToken, role });
      setSelection(null);
      setUser(res.user);
      navigateByRole(res.user);
    } catch (err) {
      const msg =
        err instanceof ApiProblemError ? err.problem.detail : 'El pase de 120s expiró.';
      Alert.alert('Error seleccionando perfil', msg);
      setSelection(null);
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={styles.container}>
      <Text style={styles.eyebrow}>INGRESO</Text>
      <Text style={styles.title}>Inicia sesión</Text>

      <Text style={styles.label}>Correo electrónico</Text>
      <TextInput
        style={styles.input}
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        keyboardType="email-address"
        placeholder="correo@ejemplo.com"
      />

      <Text style={styles.label}>Contraseña</Text>
      <TextInput
        style={styles.input}
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        placeholder="••••••••"
      />

      <Pressable style={styles.btn} onPress={handleLogin} disabled={loading}>
        {loading ? (
          <ActivityIndicator color="#F4EFE6" />
        ) : (
          <Text style={styles.btnText}>Entrar</Text>
        )}
      </Pressable>

      <GoogleAuthButton
        label="Continuar con Google"
        disabled={loading}
        onSuccess={handleGoogleLogin}
      />

      <Pressable onPress={() => router.push('/(auth)/role-select')} style={styles.linkBtn}>
        <Text style={styles.linkText}>Crear cuenta nueva</Text>
      </Pressable>

      <Modal visible={selection !== null} transparent animationType="fade">
        <View style={styles.modalBg}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Elige con qué perfil entrar</Text>
            <Text style={styles.modalSub}>
              Tienes dos cuentas con este correo (tienes 120 s para elegir):
            </Text>
            {selection?.accounts.map((acc) => (
              <Pressable
                key={acc.role}
                style={styles.roleBtn}
                onPress={() => handleSelectRole(acc.role)}
              >
                <Text style={styles.roleBtnText}>
                  {acc.role === PublicRegisterRole.TENANT ? 'Inquilino' : 'Arrendador'} ·{' '}
                  {acc.fullName}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F4EFE6', padding: 24, justifyContent: 'center' },
  eyebrow: { fontSize: 12, fontWeight: '700', color: '#B85A2A', marginBottom: 4 },
  title: { fontSize: 26, fontWeight: '800', color: '#18272D', marginBottom: 20 },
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
  modalBg: {
    flex: 1,
    backgroundColor: 'rgba(24,39,45,0.65)',
    justifyContent: 'center',
    padding: 24,
  },
  modalCard: { backgroundColor: '#FBF8F3', borderRadius: 16, padding: 20 },
  modalTitle: { fontSize: 18, fontWeight: '800', color: '#18272D', marginBottom: 6 },
  modalSub: { fontSize: 13, color: '#4A5960', marginBottom: 14 },
  roleBtn: {
    backgroundColor: '#18272D',
    borderRadius: 10,
    paddingVertical: 12,
    paddingHorizontal: 14,
    marginBottom: 10,
  },
  roleBtnText: { color: '#F4EFE6', fontWeight: '700', textAlign: 'center' },
});