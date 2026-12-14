import { describe, expect, it } from '@jest/globals';
import { propertyRuleToText } from './property-rules';

describe('propertyRuleToText', () => {
  it('PETS con el formato nuevo', () => {
    expect(propertyRuleToText({ ruleType: 'PETS', value: 'ALLOWED' })).toBe('Se aceptan mascotas');
    expect(propertyRuleToText({ ruleType: 'PETS', value: 'NOT_ALLOWED' })).toBe(
      'No se aceptan mascotas',
    );
  });

  it('SMOKERS con el formato nuevo', () => {
    expect(propertyRuleToText({ ruleType: 'SMOKERS', value: 'ALLOWED' })).toBe(
      'Se permiten fumadores',
    );
    expect(propertyRuleToText({ ruleType: 'SMOKERS', value: 'NOT_ALLOWED' })).toBe(
      'No se permiten fumadores',
    );
  });

  it('tolera las reglas legadas guardadas con SI/NO', () => {
    expect(propertyRuleToText({ ruleType: 'PETS', value: 'SI' })).toBe('Se aceptan mascotas');
    expect(propertyRuleToText({ ruleType: 'PETS', value: 'NO' })).toBe('No se aceptan mascotas');
    expect(propertyRuleToText({ ruleType: 'SMOKERS', value: 'SI' })).toBe(
      'Se permiten fumadores',
    );
    expect(propertyRuleToText({ ruleType: 'SMOKERS', value: 'NO' })).toBe(
      'No se permiten fumadores',
    );
  });

  it('trata un valor desconocido como no permitido (conservador)', () => {
    expect(propertyRuleToText({ ruleType: 'PETS', value: 'CUALQUIERA' })).toBe(
      'No se aceptan mascotas',
    );
  });

  it('MAX_OCCUPANTS interpola el entero en texto', () => {
    expect(propertyRuleToText({ ruleType: 'MAX_OCCUPANTS', value: '3' })).toBe(
      'Máximo 3 ocupantes',
    );
    expect(propertyRuleToText({ ruleType: 'MAX_OCCUPANTS', value: ' 12 ' })).toBe(
      'Máximo 12 ocupantes',
    );
  });

  it('MIN_CONTRACT_DURATION interpola el entero en texto', () => {
    expect(propertyRuleToText({ ruleType: 'MIN_CONTRACT_DURATION', value: '12' })).toBe(
      'Contrato mínimo de 12 meses',
    );
    expect(propertyRuleToText({ ruleType: 'MIN_CONTRACT_DURATION', value: '1' })).toBe(
      'Contrato mínimo de 1 meses',
    );
  });
});
