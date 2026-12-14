import { describe, expect, it } from '@jest/globals';
import {
  CreatePropertySchema,
  PropertyRuleInputSchema,
  PropertyRuleSchema,
} from './properties.schemas';

describe('PropertyRuleInputSchema (escritura)', () => {
  it('acepta PETS/SMOKERS con ALLOWED o NOT_ALLOWED', () => {
    expect(
      PropertyRuleInputSchema.safeParse({ ruleType: 'PETS', value: 'ALLOWED' }).success,
    ).toBe(true);
    expect(
      PropertyRuleInputSchema.safeParse({ ruleType: 'SMOKERS', value: 'NOT_ALLOWED' }).success,
    ).toBe(true);
  });

  it('rechaza el formato legado SI/NO al escribir', () => {
    const result = PropertyRuleInputSchema.safeParse({ ruleType: 'PETS', value: 'SI' });
    expect(result.success).toBe(false);
    expect(result.success === false && result.error.issues[0]?.message).toBe(
      'El valor debe ser ALLOWED o NOT_ALLOWED.',
    );
  });

  it('MAX_OCCUPANTS acepta enteros en texto de 1 a 20', () => {
    for (const value of ['1', '20', '3']) {
      expect(
        PropertyRuleInputSchema.safeParse({ ruleType: 'MAX_OCCUPANTS', value }).success,
      ).toBe(true);
    }
  });

  it('MAX_OCCUPANTS rechaza 0, 21 y no enteros', () => {
    for (const value of ['0', '21', '3.5', 'abc', '-1']) {
      expect(
        PropertyRuleInputSchema.safeParse({ ruleType: 'MAX_OCCUPANTS', value }).success,
      ).toBe(false);
    }
  });

  it('MIN_CONTRACT_DURATION acepta enteros en texto de 1 a 60', () => {
    for (const value of ['1', '60', '12']) {
      expect(
        PropertyRuleInputSchema.safeParse({ ruleType: 'MIN_CONTRACT_DURATION', value }).success,
      ).toBe(true);
    }
  });

  it('MIN_CONTRACT_DURATION rechaza 0, 61 y no enteros', () => {
    for (const value of ['0', '61', '12.5', 'un año']) {
      expect(
        PropertyRuleInputSchema.safeParse({ ruleType: 'MIN_CONTRACT_DURATION', value }).success,
      ).toBe(false);
    }
  });
});

describe('PropertyRuleSchema (lectura)', () => {
  it('tolera valores legados SI/NO en la respuesta', () => {
    expect(PropertyRuleSchema.safeParse({ ruleType: 'PETS', value: 'SI' }).success).toBe(true);
    expect(PropertyRuleSchema.safeParse({ ruleType: 'SMOKERS', value: 'NO' }).success).toBe(true);
  });
});

describe('CreatePropertySchema valida las reglas del body', () => {
  const base = {
    type: 'APARTMENT' as const,
    address: 'Calle 1 #2-3',
    neighborhood: 'Chapinero',
    price: 1_000_000,
    bedrooms: 2,
    bathrooms: 1,
    rules: [
      { ruleType: 'PETS' as const, value: 'NOT_ALLOWED' },
      { ruleType: 'SMOKERS' as const, value: 'NOT_ALLOWED' },
      { ruleType: 'MAX_OCCUPANTS' as const, value: '3' },
      { ruleType: 'MIN_CONTRACT_DURATION' as const, value: '12' },
    ],
    questionnaire: {
      condition: 'GOOD' as const,
      lighting: 'GOOD' as const,
      security: 'PARTIAL' as const,
      hasLivingRoom: true,
      hasDiningRoom: false,
      hasParking: true,
    },
  };

  it('acepta un publicar con reglas en el formato nuevo', () => {
    expect(CreatePropertySchema.safeParse(base).success).toBe(true);
  });

  it('rechaza un publicar con reglas en formato legado', () => {
    const result = CreatePropertySchema.safeParse({
      ...base,
      rules: [{ ruleType: 'PETS', value: 'SI' }],
    });
    expect(result.success).toBe(false);
  });
});
