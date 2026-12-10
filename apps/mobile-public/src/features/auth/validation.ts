import { LoginSchema } from '@arriendos/api-types';

export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 72;
const BOGOTA_OFFSET_MS = 5 * 3600 * 1000;

export function normalizeEmail(value: string): string {
  return value.trim().toLowerCase();
}

export function validateEmail(value: string): string | undefined {
  const email = normalizeEmail(value);
  if (!email) return 'Escribe tu correo.';
  return LoginSchema.shape.email.safeParse(email).success
    ? undefined
    : 'Escribe un correo válido, como nombre@correo.com.';
}

export function validateFullName(value: string): string | undefined {
  const length = value.trim().length;
  if (length < 2) return 'Escribe tu nombre completo.';
  return length > 120 ? 'El nombre puede tener máximo 120 caracteres.' : undefined;
}

export function validateNewPassword(value: string): string | undefined {
  if (value.length < PASSWORD_MIN) return `Usa al menos ${PASSWORD_MIN} caracteres.`;
  return value.length > PASSWORD_MAX ? `Usa máximo ${PASSWORD_MAX} caracteres.` : undefined;
}

/** Agrega las barras mientras se escribe: "25121999" -> "25/12/1999". */
export function formatBirthDate(value: string): string {
  const digits = value.replace(/\D/g, '').slice(0, 8);
  return [digits.slice(0, 2), digits.slice(2, 4), digits.slice(4)].filter(Boolean).join('/');
}

/** "25/12/1999" -> "1999-12-25". Devuelve null si la fecha no existe (por ejemplo, 31/02/2000). */
export function toIsoBirthDate(value: string): string | null {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value);
  if (!match) return null;
  const iso = `${match[3]}-${match[2]}-${match[1]}`;
  const date = new Date(`${iso}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== iso) return null;
  return iso;
}

/** BR-27: mayor de 18 años según la fecha de Bogotá, igual que el backend. */
export function validateBirthDate(value: string, now: Date = new Date()): string | undefined {
  const iso = toIsoBirthDate(value);
  const today = new Date(now.getTime() - BOGOTA_OFFSET_MS).toISOString().slice(0, 10);
  if (!iso || iso > today || iso < '1900-01-01') {
    return 'Escribe una fecha válida: día/mes/año.';
  }
  const eighteenth = `${Number(iso.slice(0, 4)) + 18}${iso.slice(4)}`;
  return eighteenth > today ? 'Debes tener al menos 18 años para registrarte.' : undefined;
}
