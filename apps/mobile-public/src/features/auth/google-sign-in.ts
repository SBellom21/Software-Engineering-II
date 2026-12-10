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

/**
 * Abre el selector de cuentas de Google. Devuelve null si el usuario cancela.
 *
 * TODO(R1): falta el GOOGLE_OAUTH_CLIENT_ID del equipo y la librería nativa. Las pantallas ya están
 * listas: solo hay que obtener aquí el idToken.
 */
export async function signInWithGoogle(): Promise<GoogleAccount | null> {
  throw new GoogleSignInUnavailableError();
}
