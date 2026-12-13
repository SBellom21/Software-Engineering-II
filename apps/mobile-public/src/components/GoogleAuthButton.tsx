import * as Google from 'expo-auth-session/providers/google';
import * as WebBrowser from 'expo-web-browser';
import { useEffect } from 'react';
import { Alert, Pressable, StyleSheet, Text } from 'react-native';

WebBrowser.maybeCompleteAuthSession();

const env = (
  globalThis as { process?: { env?: Record<string, string | undefined> } }
).process?.env;

const WEB_CLIENT_ID = env?.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID ?? '';
const IOS_CLIENT_ID = env?.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID || WEB_CLIENT_ID;
const ANDROID_CLIENT_ID = env?.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID || WEB_CLIENT_ID;

export interface GoogleTokenResult {
  idToken: string;
  email: string;
  fullName: string;
}

interface GoogleAuthButtonProps {
  label?: string;
  disabled?: boolean;
  onSuccess: (result: GoogleTokenResult) => void;
}

function decodeJwtPayload(token: string): Record<string, unknown> {
  try {
    const base64Url = token.split('.')[1] ?? '';
    const base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/');
    const decodeB64 = (globalThis as unknown as { atob: (s: string) => string }).atob;
    const json = decodeURIComponent(
      decodeB64(base64)
        .split('')
        .map((c: string) => `%${`00${c.charCodeAt(0).toString(16)}`.slice(-2)}`)
        .join(''),
    );
    return JSON.parse(json) as Record<string, unknown>;
  } catch {
    return {};
  }
}

export function GoogleAuthButton({
  label = 'Continuar con Google',
  disabled = false,
  onSuccess,
}: GoogleAuthButtonProps) {
  const isConfigured =
    Boolean(WEB_CLIENT_ID) && WEB_CLIENT_ID.endsWith('.apps.googleusercontent.com');

  const [request, response, promptAsync] = Google.useIdTokenAuthRequest({
    clientId: WEB_CLIENT_ID || 'unconfigured.apps.googleusercontent.com',
    iosClientId: IOS_CLIENT_ID || 'unconfigured.apps.googleusercontent.com',
    androidClientId: ANDROID_CLIENT_ID || 'unconfigured.apps.googleusercontent.com',
    webClientId: WEB_CLIENT_ID || 'unconfigured.apps.googleusercontent.com',
  });

  useEffect(() => {
    if (response?.type === 'success') {
      const idToken =
        response.params?.id_token ?? response.authentication?.idToken ?? undefined;
      if (!idToken) {
        Alert.alert('Google Sign-In', 'Google no devolvió el id_token.');
        return;
      }
      const claims = decodeJwtPayload(idToken);
      const email = typeof claims.email === 'string' ? claims.email.toLowerCase() : '';
      const fullName = typeof claims.name === 'string' ? claims.name : 'Usuario Google';
      onSuccess({ idToken, email, fullName });
    } else if (response?.type === 'error') {
      Alert.alert('Google Sign-In', response.error?.message ?? 'No se pudo iniciar con Google.');
    }
  }, [response, onSuccess]);

  const handlePress = () => {
    if (!isConfigured) {
      Alert.alert(
        'Google Sign-In no configurado',
        'Define EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID antes de iniciar Expo.',
      );
      return;
    }
    void promptAsync();
  };

  return (
    <Pressable
      style={[styles.btn, (!request || disabled) && styles.btnDisabled]}
      onPress={handlePress}
      disabled={!request || disabled}
    >
      <Text style={styles.btnText}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  btn: {
    marginTop: 10,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#D9D2C5',
    borderRadius: 12,
    paddingVertical: 13,
    alignItems: 'center',
  },
  btnDisabled: { opacity: 0.6 },
  btnText: { color: '#18272D', fontSize: 15, fontWeight: '700' },
});
