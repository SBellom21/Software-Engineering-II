import type { PropertyRule } from './properties.schemas';

/**
 * Formato legado de reglas booleanas: el wizard antiguo escribía 'SI'/'NO'
 * y puede haber filas en la DB con esos valores. Se toleran en la lectura.
 */
const ALLOWED_VALUES = new Set(['ALLOWED', 'SI']);
const NOT_ALLOWED_VALUES = new Set(['NOT_ALLOWED', 'NO']);

function isAllowed(value: string): boolean {
  const normalized = value.trim().toUpperCase();
  if (ALLOWED_VALUES.has(normalized)) {
    return true;
  }
  if (NOT_ALLOWED_VALUES.has(normalized)) {
    return false;
  }
  // Valor desconocido: se trata como no permitido (conservador).
  return false;
}

/**
 * Convierte una regla de la propiedad a texto en español para mostrar en la
 * UI. Tolerante a valores legados ('SI'/'NO') y a cualquier texto en las
 * reglas numéricas (se interpola tal cual).
 */
export function propertyRuleToText(rule: PropertyRule): string {
  switch (rule.ruleType) {
    case 'PETS':
      return isAllowed(rule.value) ? 'Se aceptan mascotas' : 'No se aceptan mascotas';
    case 'SMOKERS':
      return isAllowed(rule.value) ? 'Se permiten fumadores' : 'No se permiten fumadores';
    case 'MAX_OCCUPANTS':
      return `Máximo ${rule.value.trim()} ocupantes`;
    case 'MIN_CONTRACT_DURATION':
      return `Contrato mínimo de ${rule.value.trim()} meses`;
    default: {
      const exhaustive: never = rule.ruleType;
      return exhaustive;
    }
  }
}
