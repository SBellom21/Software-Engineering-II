import { DomainErrorCode } from '@arriendos/api-types';
import { ApiProblemError } from '../../services/api-client';
import { GoogleSignInError, GoogleSignInUnavailableError } from './google-sign-in';

const MESSAGES: Partial<Record<string, string>> = {
  [DomainErrorCode.AUTH_INVALID_CREDENTIALS]:
    'Los datos de ingreso no son correctos. Revísalos o crea una cuenta.',
  [DomainErrorCode.BR_21_ACCOUNT_SUSPENDED]: 'Tu cuenta está suspendida o bloqueada.',
  [DomainErrorCode.BR_27_UNDERAGE_USER]: 'Debes tener al menos 18 años para registrarte.',
  [DomainErrorCode.BR_29_DUPLICATE_ROLE_ACCOUNT]:
    'Ya tienes una cuenta de este tipo con ese correo. Inicia sesión.',
  [DomainErrorCode.AUTH_SELECTION_TOKEN_INVALID]:
    'Pasó mucho tiempo sin elegir un perfil. Inicia sesión de nuevo.',
  [DomainErrorCode.AUTH_GOOGLE_TOKEN_INVALID]:
    'No pudimos verificar tu cuenta de Google. Inténtalo de nuevo.',
  [DomainErrorCode.VALIDATION_ERROR]: 'Revisa los datos e inténtalo de nuevo.',
};

export function isProblem(error: unknown, code: DomainErrorCode): boolean {
  return error instanceof ApiProblemError && error.problem.code === code;
}

export function getAuthErrorMessage(error: unknown): string {
  if (error instanceof GoogleSignInUnavailableError || error instanceof GoogleSignInError) {
    return error.message;
  }
  if (error instanceof ApiProblemError) {
    return MESSAGES[error.problem.code] ?? 'Algo salió mal. Inténtalo de nuevo en un momento.';
  }
  return 'No pudimos conectarnos. Revisa tu internet e inténtalo de nuevo.';
}
