import { RuleType } from '@arriendos/api-types';
import { PropertyRule, RulesProperty } from './official-requests-api';

export type RuleKind = 'forbidden' | 'allowed' | 'people' | 'calendar';

export interface RuleView {
  kind: RuleKind;
  text: string;
}

const NO = ['no', 'false', '0', 'prohibido', 'prohibidas', 'prohibidos', 'no permitido'];
const YES = ['si', 'sí', 'true', '1', 'permitido', 'permitidas', 'permitidos'];

/** El backend guarda value como texto libre: se interpretan las formas más comunes. */
function yesNo(value: string): boolean | null {
  const normalized = value.trim().toLowerCase();
  if (NO.includes(normalized)) return false;
  if (YES.includes(normalized)) return true;
  return null;
}

function count(value: string): number | null {
  const match = /\d+/.exec(value);
  return match ? Number(match[0]) : null;
}

export function describeRule({ ruleType, value }: PropertyRule): RuleView {
  switch (ruleType) {
    case RuleType.PETS:
    case RuleType.SMOKERS: {
      const pets = ruleType === RuleType.PETS;
      const allowed = yesNo(value);
      if (allowed === null)
        return { kind: 'forbidden', text: `${pets ? 'Mascotas' : 'Fumar'}: ${value}` };
      if (pets)
        return allowed
          ? { kind: 'allowed', text: 'Se permiten mascotas' }
          : { kind: 'forbidden', text: 'No se permiten mascotas' };
      return allowed
        ? { kind: 'allowed', text: 'Se permite fumar' }
        : { kind: 'forbidden', text: 'No se permite fumar' };
    }
    case RuleType.MAX_OCCUPANTS: {
      const people = count(value);
      return {
        kind: 'people',
        text:
          people === null
            ? `Máximo de personas: ${value}`
            : `Máximo ${people} ${people === 1 ? 'persona' : 'personas'}`,
      };
    }
    case RuleType.MIN_CONTRACT_DURATION: {
      const months = count(value);
      return {
        kind: 'calendar',
        text:
          months === null
            ? `Estancia mínima: ${value}`
            : `Estancia mínima de ${months} ${months === 1 ? 'mes' : 'meses'}`,
      };
    }
    default:
      return { kind: 'forbidden', text: value };
  }
}

const ORDER: RuleType[] = [
  RuleType.PETS,
  RuleType.SMOKERS,
  RuleType.MAX_OCCUPANTS,
  RuleType.MIN_CONTRACT_DURATION,
];

export function sortRules(rules: PropertyRule[]): PropertyRule[] {
  return [...rules].sort((a, b) => ORDER.indexOf(a.ruleType) - ORDER.indexOf(b.ruleType));
}

const money = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 0 });

export function propertyTitle(property: RulesProperty): string {
  const type = property.type === 'HOUSE' ? 'Casa' : 'Apartamento';
  return `${type} · ${property.neighborhood} · $${money.format(property.price)}`;
}
