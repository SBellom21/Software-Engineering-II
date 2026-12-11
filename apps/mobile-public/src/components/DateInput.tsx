import { useState } from 'react';
import { Input } from './Input';
import { isAdult, maskDate, parseDisplay, toDisplay } from '../utils/date';

interface DateInputProps {
  label: string;
  /** Valor en la API: AAAA-MM-DD o ''. Solo cambia vía `onChange`. */
  value: string;
  onChange: (iso: string) => void;
  onBlur?: () => void;
  /** Error del padre (p. ej. al enviar); el interno tiene prioridad. */
  error?: string;
  hint?: string;
}

const FORMAT_ERROR = 'Usa el formato DD/MM/AAAA.';
const IMPOSSIBLE_ERROR = 'Esa fecha no existe. Revisa el día y el mes.';
const ADULT_ERROR = 'Debes ser mayor de edad (18 años o más) para registrarte.';

/**
 * Campo de fecha con máscara DD/MM/AAAA (teclado numérico) que emite el valor
 * en AAAA-MM-DD. Valida formato, fecha real y mayoría de edad al perder el
 * foco; no emite valores que no sean una fecha real.
 */
export function DateInput({ label, value, onChange, onBlur, error, hint }: DateInputProps) {
  const [display, setDisplay] = useState(() => toDisplay(value));
  const [internalError, setInternalError] = useState<string | null>(null);

  const handleChange = (raw: string) => {
    const masked = maskDate(raw);
    setDisplay(masked);
    setInternalError(null);
    if (masked === '') {
      onChange('');
      return;
    }
    if (masked.replace(/\D/g, '').length < 8) {
      return; // incompleto: aún no emitimos
    }
    const iso = parseDisplay(masked);
    if (iso) {
      onChange(iso);
    }
    // 8 dígitos pero fecha imposible: no emitimos, el error sale al salir del campo.
  };

  const handleBlur = () => {
    if (display === '') {
      onChange('');
      setInternalError(null);
    } else if (display.replace(/\D/g, '').length < 8) {
      onChange('');
      setInternalError(FORMAT_ERROR);
    } else {
      const iso = parseDisplay(display);
      if (!iso) {
        onChange('');
        setInternalError(IMPOSSIBLE_ERROR);
      } else {
        onChange(iso);
        setInternalError(isAdult(iso) ? null : ADULT_ERROR);
      }
    }
    onBlur?.();
  };

  return (
    <Input
      label={label}
      value={display}
      onChangeText={handleChange}
      onBlur={handleBlur}
      error={internalError ?? error}
      hint={hint}
      keyboardType="numeric"
      autoCapitalize="none"
      autoComplete="off"
      textContentType="none"
      placeholder="DD/MM/AAAA"
      accessibilityHint={hint ?? 'Usa el formato día, mes y año: DD/MM/AAAA'}
    />
  );
}
