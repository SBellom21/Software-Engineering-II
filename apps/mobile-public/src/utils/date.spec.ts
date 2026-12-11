import { describe, expect, it } from '@jest/globals';
import { age, isAdult, isRealDate, maskDate, parseDisplay, toDisplay } from './date';

describe('maskDate', () => {
  it('aplica la máscara progresivamente', () => {
    expect(maskDate('')).toBe('');
    expect(maskDate('1')).toBe('1');
    expect(maskDate('12')).toBe('12');
    expect(maskDate('123')).toBe('12/3');
    expect(maskDate('1203')).toBe('12/03');
    expect(maskDate('12032')).toBe('12/03/2');
    expect(maskDate('12032000')).toBe('12/03/2000');
  });

  it('ignora todo lo que no sea dígito y recorta a 8 dígitos', () => {
    expect(maskDate('a1b2')).toBe('12');
    expect(maskDate('12/03/2000')).toBe('12/03/2000');
    expect(maskDate('120320009999')).toBe('12/03/2000');
  });
});

describe('toDisplay', () => {
  it('convierte ISO a DD/MM/AAAA', () => {
    expect(toDisplay('2000-03-12')).toBe('12/03/2000');
  });

  it('devuelve vacío para entradas que no son ISO', () => {
    expect(toDisplay('')).toBe('');
    expect(toDisplay('12/03/2000')).toBe('');
    expect(toDisplay('2000-13-01')).toBe('');
  });
});

describe('parseDisplay', () => {
  it('convierte DD/MM/AAAA válida a ISO', () => {
    expect(parseDisplay('12/03/2000')).toBe('2000-03-12');
    expect(parseDisplay('29/02/2024')).toBe('2024-02-29');
  });

  it('rechaza fechas inexistentes y formatos incompletos', () => {
    expect(parseDisplay('31/02/2024')).toBeNull();
    expect(parseDisplay('29/02/2023')).toBeNull();
    expect(parseDisplay('12/13/2000')).toBeNull();
    expect(parseDisplay('00/01/2000')).toBeNull();
    expect(parseDisplay('1/2/2000')).toBeNull();
    expect(parseDisplay('12/03/200')).toBeNull();
    expect(parseDisplay('')).toBeNull();
  });
});

describe('isRealDate', () => {
  it('acepta fechas reales y rechaza imposibles', () => {
    expect(isRealDate('2024-02-29')).toBe(true);
    expect(isRealDate('2023-02-29')).toBe(false);
    expect(isRealDate('2024-04-31')).toBe(false);
    expect(isRealDate('')).toBe(false);
    expect(isRealDate('no-es-fecha')).toBe(false);
  });
});

describe('age / isAdult (BR-27)', () => {
  const birth = '2008-06-15';

  it('cumple 18 años exactamente el día del cumpleaños', () => {
    expect(age(birth, new Date('2026-06-15T12:00:00Z'))).toBe(18);
    expect(isAdult(birth, new Date('2026-06-15T12:00:00Z'))).toBe(true);
  });

  it('es menor el día anterior al cumpleaños', () => {
    expect(age(birth, new Date('2026-06-14T12:00:00Z'))).toBe(17);
    expect(isAdult(birth, new Date('2026-06-14T12:00:00Z'))).toBe(false);
  });

  it('la fecha inválida no es adulta', () => {
    expect(age('2024-02-30')).toBeNull();
    expect(isAdult('2024-02-30')).toBe(false);
  });
});
