import { Platform } from 'react-native';

export interface GoogleAccount {
  idToken: string;
  email: string;
  fullName: string;
}

export class GoogleSignInUnavailableError extends Error {
  constructor() {
    super('El ingreso con Google aún no está disponible. Usa tu correo por ahora.');
    this.name = 'GoogleSignInUnavailableError';
  }
}

export class GoogleSignInError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'GoogleSignInError';
  }
}

/**
 * IDs de cliente de Google Cloud. Expo los toma del .env al compilar:
 *   EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID = el mismo GOOGLE_OAUTH_CLIENT_ID del backend (tipo "Web").
 *   EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID = opcional, solo para iPhone.
 * Se escriben como process.env.EXPO_PUBLIC_... para que Expo pueda reemplazarlos.
 */
declare const process: { env: Record<string, string | undefined> };

const WEB_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID;
const IOS_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID;

export function isGoogleSignInConfigured(): boolean {
  return (
    Platform.OS !== 'web' &&
    typeof WEB_CLIENT_ID === 'string' &&
    WEB_CLIENT_ID.endsWith('.apps.googleusercontent.com') &&
    !WEB_CLIENT_ID.startsWith('your-')
  );
}

type GoogleModule = typeof import('@react-native-google-signin/google-signin');
let googleModule: Promise<GoogleModule> | null = null;

/**
 * La librería se carga solo al tocar el botón: si la app corre en Expo Go
 * (sin el módulo nativo), cargarla al inicio cerraría la app.
 */
async function loadGoogle(): Promise<GoogleModule> {
  if (!isGoogleSignInConfigured()) throw new GoogleSignInUnavailableError();
  googleModule ??= import('@react-native-google-signin/google-signin').then((google) => {
    google.GoogleSignin.configure({ webClientId: WEB_CLIENT_ID, iosClientId: IOS_CLIENT_ID });
    return google;
  });
  try {
    return await googleModule;
  } catch {
    googleModule = null;
    throw new GoogleSignInUnavailableError();
  }
}

/**
 * Abre el selector de cuentas de Google y devuelve el idToken que verifica el backend.
 * Devuelve null si el usuario cancela.
 */
export async function signInWithGoogle(): Promise<GoogleAccount | null> {
  const { GoogleSignin, isErrorWithCode, isSuccessResponse, statusCodes } = await loadGoogle();
  try {
    await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
    const response = await GoogleSignin.signIn();
    if (!isSuccessResponse(response)) return null;

    const { idToken, user } = response.data;
    if (!idToken) {
      throw new GoogleSignInError('Google no devolvió tus datos. Inténtalo de nuevo.');
    }
    const fullName =
      user.name ?? [user.givenName, user.familyName].filter(Boolean).join(' ').trim();
    return { idToken, email: user.email, fullName };
  } catch (error) {
    if (error instanceof GoogleSignInError) throw error;
    if (isErrorWithCode(error)) {
      if (error.code === statusCodes.SIGN_IN_CANCELLED || error.code === statusCodes.IN_PROGRESS) {
        return null;
      }
      if (error.code === statusCodes.PLAY_SERVICES_NOT_AVAILABLE) {
        throw new GoogleSignInError(
          'Necesitas Google Play Services actualizado para ingresar con Google.',
        );
      }
    }
    throw new GoogleSignInError('No pudimos ingresar con Google. Inténtalo de nuevo.');
  } finally {
    // Cierra la sesión de Google en el celular para que la próxima vez pregunte qué cuenta usar.
    void GoogleSignin.signOut().catch(() => undefined);
  }
}
