/**
 * Estructura mínima de un issue de Zod (los esquemas vienen de
 * @arriendos/api-types): se modela estructuralmente para no añadir zod como
 * dependencia de la app.
 */
interface ZodIssueLike {
  code: string;
  path: PropertyKey[];
  message: string;
  validation?: unknown;
  minimum?: unknown;
  maximum?: unknown;
}

interface ZodErrorLike {
  issues: readonly ZodIssueLike[];
}

/**
 * Errores de la API en formato RFC 9457 (Problem Details): el campo `code`
 * manda y se traduce aquí. Cualquier code no listado usa un mensaje genérico.
 */
const MESSAGES: Record<string, string> = {
  VALIDATION_ERROR: 'Revisa los datos del formulario.',
  AUTH_INVALID_CREDENTIALS: 'Email o contraseña incorrectos.',
  BR_29_DUPLICATE_ROLE_ACCOUNT: 'Ya existe una cuenta con ese email para ese rol.',
  BR_21_ACCOUNT_SUSPENDED: 'La cuenta está suspendida y no puede iniciar sesión.',
  BR_27_UNDERAGE_USER: 'Debes ser mayor de edad (18 años o más) para registrarte.',
  AUTH_REQUIRED: 'Tu sesión expiró. Inicia sesión de nuevo.',
  AUTH_REFRESH_INVALID: 'Tu sesión expiró. Inicia sesión de nuevo.',
  AUTH_TOKEN_INVALID: 'No pudimos validar tu sesión. Inicia sesión de nuevo.',
  RESOURCE_NOT_FOUND: 'No encontramos lo que buscas.',
  AUTH_ROLE_FORBIDDEN: 'No tienes permiso para esta acción.',
  PROPERTY_NOT_FOUND: 'La propiedad no existe o no te pertenece.',
  PROPERTY_DEACTIVATED: 'Esta propiedad ya está desactivada.',
  LEASE_ACTIVE: 'No se puede desactivar: la propiedad tiene un contrato activo.',
  SCORING_MODEL_MISSING:
    'No podemos calcular el puntaje de tu propiedad ahora. Inténtalo de nuevo más tarde.',
  INTERNAL_ERROR: 'Ocurrió un error en el servidor. Inténtalo de nuevo.',
};

const GENERIC_MESSAGE = 'Ocurrió un error. Inténtalo de nuevo.';

/** Errores del servidor que corresponden a un campo concreto del formulario. */
const SERVER_FIELD: Record<string, string> = {
  AUTH_INVALID_CREDENTIALS: 'password',
  BR_29_DUPLICATE_ROLE_ACCOUNT: 'email',
  BR_27_UNDERAGE_USER: 'birthDate',
};

/** Campo que debe mostrar el error del servidor; null = error de formulario. */
export function serverFieldFor(code: string): string | null {
  return SERVER_FIELD[code] ?? null;
}

export function errorMessage(code: string | undefined): string {
  if (!code) {
    return GENERIC_MESSAGE;
  }
  return MESSAGES[code] ?? GENERIC_MESSAGE;
}

/** Error de API: siempre expone un `code` y un mensaje ya traducido. */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string) {
    super(errorMessage(code));
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

/** Mensajes en español para los fallos de validación del formulario (Zod). */
function zodIssueMessage(issue: ZodIssueLike): string {
  switch (issue.code) {
    case 'invalid_type':
      return issue.message.includes('Required') || issue.message.includes('required')
        ? 'Este campo es obligatorio.'
        : 'Valor inválido.';
    case 'invalid_string':
      if (issue.validation === 'email') {
        return 'Ingresa un email válido.';
      }
      if (issue.validation === 'url') {
        return 'Ingresa una URL válida.';
      }
      return issue.message;
    case 'too_small':
      return `Debe tener al menos ${String(issue.minimum)} caracteres.`;
    case 'too_big':
      return `Debe tener como máximo ${String(issue.maximum)} caracteres.`;
    default:
      return issue.message;
  }
}

/** Agrupa los errores de Zod por campo para marcar el formulario. */
export function zodFieldErrors(error: ZodErrorLike): Record<string, string> {
  const fields: Record<string, string> = {};
  for (const issue of error.issues) {
    const field = issue.path.join('.') || 'form';
    if (!(field in fields)) {
      fields[field] = zodIssueMessage(issue);
    }
  }
  return fields;
}
