import * as SecureStore from 'expo-secure-store';

const ACCESS_TOKEN_KEY = 'arriendos.accessToken';
const REFRESH_TOKEN_KEY = 'arriendos.refreshToken';

export interface StoredSessionTokens {
  accessToken: string;
  refreshToken: string;
}

export async function saveSessionTokens(tokens: StoredSessionTokens): Promise<void> {
  await Promise.all([
    SecureStore.setItemAsync(ACCESS_TOKEN_KEY, tokens.accessToken),
    SecureStore.setItemAsync(REFRESH_TOKEN_KEY, tokens.refreshToken),
  ]);
}

export async function getAccessToken(): Promise<string | null> {
  return SecureStore.getItemAsync(ACCESS_TOKEN_KEY);
}

export async function getRefreshToken(): Promise<string | null> {
  return SecureStore.getItemAsync(REFRESH_TOKEN_KEY);
}

export async function clearSessionTokens(): Promise<void> {
  await Promise.all([
    SecureStore.deleteItemAsync(ACCESS_TOKEN_KEY),
    SecureStore.deleteItemAsync(REFRESH_TOKEN_KEY),
  ]);
}
