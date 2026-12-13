import * as LocalAuthentication from 'expo-local-authentication';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { AdminLoginSchema, AdminMfaVerifySchema } from '@arriendos/api-types';
import { adminLogin, adminVerifyMfa, AdminProblemError } from '../services/admin-api';

export default function AdminLoginScreen() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [mfaSessionToken, setMfaSessionToken] = useState<string | null>(null);
  const [totpCode, setTotpCode] = useState('');
  const [loading, setLoading] = useState(false);

  const handleStep1 = async () => {
    const parsed = AdminLoginSchema.safeParse({ email: email.trim(), password });
    if (!parsed.success) {
      Alert.alert('Datos inválidos', parsed.error.issues[0]?.message ?? 'Revisa tus datos');
      return;
    }
    setLoading(true);
    try {
      const res = await adminLogin(parsed.data);
      setMfaSessionToken(res.mfaSessionToken);
    } catch (err) {
      const msg = err instanceof AdminProblemError ? err.problem.detail : 'Acceso denegado.';
      Alert.alert('Login Admin', msg);
    } finally {
      setLoading(false);
    }
  };

  const handleStep2MfaAndBiometrics = async () => {
    if (!mfaSessionToken) return;
    const parsed = AdminMfaVerifySchema.safeParse({ mfaSessionToken, totpCode: totpCode.trim() });
    if (!parsed.success) {
      Alert.alert('TOTP inválido', parsed.error.issues[0]?.message ?? '6 dígitos requeridos');
      return;
    }

    const hasHardware = await LocalAuthentication.hasHardwareAsync();
    const enrolled = await LocalAuthentication.isEnrolledAsync();
    if (hasHardware && enrolled) {
      const bio = await LocalAuthentication.authenticateAsync({
        promptMessage: 'Confirma tu identidad biométrica para Backoffice',
        cancelLabel: 'Cancelar',
      });
      if (!bio.success) {
        Alert.alert('Biometría requerida', 'No se pudo verificar tu biometría.');
        return;
      }
    }

    setLoading(true);
    try {
      await adminVerifyMfa(parsed.data);
      router.replace('/queue');
    } catch (err) {
      const msg = err instanceof AdminProblemError ? err.problem.detail : 'Código TOTP inválido.';
      Alert.alert('MFA', msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={styles.container}>
      <Text style={styles.eyebrow}>BACKOFFICE RESTRINGIDO · ADMIN</Text>
      <Text style={styles.title}>Arriendos Bogotá D.C.</Text>
      <Text style={styles.sub}>Capturas bloqueadas · Token 5 min en RAM · TOTP + Biometría</Text>

      {!mfaSessionToken ? (
        <>
          <TextInput
            style={styles.input}
            placeholder="Correo administrador"
            placeholderTextColor="#94A3B8"
            autoCapitalize="none"
            keyboardType="email-address"
            value={email}
            onChangeText={setEmail}
          />
          <TextInput
            style={styles.input}
            placeholder="Contraseña"
            placeholderTextColor="#94A3B8"
            secureTextEntry
            value={password}
            onChangeText={setPassword}
          />
          <Pressable style={styles.btn} onPress={handleStep1} disabled={loading}>
            {loading ? (
              <ActivityIndicator color="#0F172A" />
            ) : (
              <Text style={styles.btnText}>Continuar a MFA</Text>
            )}
          </Pressable>
        </>
      ) : (
        <>
          <TextInput
            style={styles.input}
            placeholder="Código TOTP (6 dígitos)"
            placeholderTextColor="#94A3B8"
            keyboardType="numeric"
            maxLength={6}
            value={totpCode}
            onChangeText={setTotpCode}
          />
          <Pressable style={styles.btn} onPress={handleStep2MfaAndBiometrics} disabled={loading}>
            {loading ? (
              <ActivityIndicator color="#0F172A" />
            ) : (
              <Text style={styles.btnText}>Verificar TOTP + Biometría</Text>
            )}
          </Pressable>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0F172A', padding: 24, justifyContent: 'center' },
  eyebrow: { fontSize: 11, fontWeight: '700', color: '#E68A56', marginBottom: 4 },
  title: { fontSize: 24, fontWeight: '800', color: '#F8FAFC', marginBottom: 6 },
  sub: { fontSize: 12, color: '#94A3B8', marginBottom: 24 },
  input: {
    backgroundColor: '#1E293B',
    borderWidth: 1,
    borderColor: '#334155',
    borderRadius: 10,
    padding: 13,
    color: '#F8FAFC',
    marginBottom: 14,
  },
  btn: {
    backgroundColor: '#E68A56',
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
  },
  btnText: { color: '#0F172A', fontWeight: '800', fontSize: 15 },
});
