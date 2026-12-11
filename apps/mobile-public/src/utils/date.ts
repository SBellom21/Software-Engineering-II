/**
 * Utilidades puras de fecha para el formulario de registro.
 * La UI muestra DD/MM/AAAA; a la API se envía AAAA-MM-DD (BR-27: >= 18 años).
 * `today` es opcional para poder testear los límites de edad.
 */

const DISPLAY_RE = /^(\d{2})\/(\d{2})\/(\d{4})$/;
const ISO_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

function daysInMonth(year: number, month: number): number {
  // month es 1-12; el día 0 del mes siguiente es el último día del mes pedido.
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** AAAA-MM-DD → { year, month, day } si es una fecha de calendario real; si no, null. */
function fromIso(iso: string): { year: number; month: number; day: number } | null {
  const match = ISO_RE.exec(iso);
  if (!match) {
    return null;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12) {
    return null;
  }
  if (day < 1 || day > daysInMonth(year, month)) {
    return null;
  }
  return { year, month, day };
}

/** Convierte un ISO AAAA-MM-DD a la vista DD/MM/AAAA ('' si no es una fecha real). */
export function toDisplay(iso: string): string {
  const parts = fromIso(iso);
  if (!parts) {
    return '';
  }
  const day = String(parts.day).padStart(2, '0');
  const month = String(parts.month).padStart(2, '0');
  return `${day}/${month}/${String(parts.year)}`;
}

/** Deja solo dígitos (máx. 8) y aplica la máscara DD/MM/AAAA. */
export function maskDate(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 8);
  if (digits.length <= 2) {
    return digits;
  }
  if (digits.length <= 4) {
    return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  }
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
}

/** DD/MM/AAAA → AAAA-MM-DD, o null si está incompleto o no es una fecha real. */
export function parseDisplay(display: string): string | null {
  const match = DISPLAY_RE.exec(display);
  if (!match) {
    return null;
  }
  const [, dayText, monthText, yearText] = match;
  const parts = fromIso(`${yearText}-${monthText}-${dayText}`);
  if (!parts) {
    return null;
  }
  return `${yearText}-${monthText}-${dayText}`;
}

/** true si el ISO es una fecha de calendario real (p. ej. no 31/02). */
export function isRealDate(iso: string): boolean {
  return fromIso(iso) !== null;
}

/** Edad cumplida en `today` (UTC, misma regla que el backend); null si la fecha no es real. */
export function age(iso: string, today: Date = new Date()): number | null {
  const parts = fromIso(iso);
  if (!parts) {
    return null;
  }
  const birth = new Date(Date.UTC(parts.year, parts.month - 1, parts.day));
  let years = today.getUTCFullYear() - birth.getUTCFullYear();
  const monthDiff = today.getUTCMonth() - birth.getUTCMonth();
  if (monthDiff < 0 || (monthDiff === 0 && today.getUTCDate() < birth.getUTCDate())) {
    years -= 1;
  }
  return years;
}

/** BR-27: >= 18 años. */
export function isAdult(iso: string, today: Date = new Date()): boolean {
  const years = age(iso, today);
  return years !== null && years >= 18;
}
