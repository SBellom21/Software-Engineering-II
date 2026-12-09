import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

/**
 * Sesión del usuario.
 * - Refresh token: persistido (clave de arranque de la sesión).
 * - Access token: SOLO en memoria; si se pierde, se recupera con /auth/refresh.
 *
 * En móvil se usa expo-secure-store (Keychain/Keystore). En web expo-secure-store
 * no está disponible (su módulo nativo es `{}`), así que se usa localStorage.
 * Toda lectura/escritura va en try/catch: un fallo de storage no debe romper la app.
 */
const REFRESH_TOKEN_KEY = 'arriendos.refresh-token';

let accessToken: string | null = null;

export function getAccessToken(): string | null {
  return accessToken;
}

export function setAccessToken(token: string | null): void {
  accessToken = token;
}

export async function getRefreshToken(): Promise<string | null> {
  if (Platform.OS === 'web') {
    try {
      return globalThis.localStorage?.getItem(REFRESH_TOKEN_KEY) ?? null;
    } catch {
      return null;
    }
  }
  try {
    return await SecureStore.getItemAsync(REFRESH_TOKEN_KEY);
  } catch {
    return null;
  }
}

export async function setRefreshToken(token: string): Promise<void> {
  if (Platform.OS === 'web') {
    try {
      globalThis.localStorage?.setItem(REFRESH_TOKEN_KEY, token);
    } catch {
      // Storage lleno o bloqueado (modo privado): la sesión no persiste.
    }
    return;
  }
  try {
    await SecureStore.setItemAsync(REFRESH_TOKEN_KEY, token);
  } catch {
    // Idem: se continúa sin persistir.
  }
}

export async function clearSession(): Promise<void> {
  accessToken = null;
  if (Platform.OS === 'web') {
    try {
      globalThis.localStorage?.removeItem(REFRESH_TOKEN_KEY);
    } catch {
      // Ignorado a propósito.
    }
    return;
  }
  try {
    await SecureStore.deleteItemAsync(REFRESH_TOKEN_KEY);
  } catch {
    // Ignorado a propósito.
  }
}
