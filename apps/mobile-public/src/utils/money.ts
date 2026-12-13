/** Solo dígitos: lo que se guarda es el número crudo. */
export function digitsOnly(text: string): string {
  return text.replace(/\D/g, '');
}

/** Formato pesos colombianos al mostrar desde dígitos crudos ("1.500.000"). */
export function formatCOP(digits: string): string {
  if (!digits) {
    return '';
  }
  return Number(digits)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

/**
 * Formatea un Decimal serializado como string ("1500000.00") sin convertir a
 * Number: se agrupa la parte entera con puntos y se recortan los ceros
 * decimales ("1.500.000"), para no perder precisión en montos grandes.
 */
export function formatDecimalCOP(value: string): string {
  const match = /^(\d+)(?:\.(\d+))?$/.exec(value.trim());
  const whole = match?.[1];
  if (!match || !whole) {
    return value;
  }
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const fraction = (match[2] ?? '').replace(/0+$/, '');
  return fraction ? `${grouped},${fraction}` : grouped;
}
