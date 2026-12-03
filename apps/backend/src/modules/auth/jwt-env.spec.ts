import { assertJwtSecrets } from './jwt-env';

describe('assertJwtSecrets (arranque)', () => {
  const complete = {
    JWT_ACCESS_SECRET: 'access-secret-de-prueba',
    JWT_REFRESH_SECRET: 'refresh-secret-de-prueba',
  };

  it('con ambas variables definidas no falla', () => {
    expect(() => assertJwtSecrets(complete as NodeJS.ProcessEnv)).not.toThrow();
  });

  it('si falta JWT_ACCESS_SECRET el arranque falla diciendo cuál falta', () => {
    expect(() => assertJwtSecrets({ JWT_REFRESH_SECRET: 'r' } as NodeJS.ProcessEnv)).toThrow(
      /JWT_ACCESS_SECRET/,
    );
  });

  it('si falta JWT_REFRESH_SECRET el arranque falla diciendo cuál falta', () => {
    expect(() => assertJwtSecrets({ JWT_ACCESS_SECRET: 'a' } as NodeJS.ProcessEnv)).toThrow(
      /JWT_REFRESH_SECRET/,
    );
  });

  it('si faltan ambas, el error nombra las dos', () => {
    expect(() => assertJwtSecrets({} as NodeJS.ProcessEnv)).toThrow(
      /JWT_ACCESS_SECRET.*JWT_REFRESH_SECRET/,
    );
  });

  it.each([
    ['vacía', ''],
    ['solo espacios', '   '],
  ])('JWT_ACCESS_SECRET %s => falla (sin valores por defecto)', (_label, value) => {
    expect(() =>
      assertJwtSecrets({ JWT_ACCESS_SECRET: value, JWT_REFRESH_SECRET: 'r' } as NodeJS.ProcessEnv),
    ).toThrow(/JWT_ACCESS_SECRET/);
  });

  it('JWT_REFRESH_SECRET vacía => falla', () => {
    expect(() =>
      assertJwtSecrets({ JWT_ACCESS_SECRET: 'a', JWT_REFRESH_SECRET: '' } as NodeJS.ProcessEnv),
    ).toThrow(/JWT_REFRESH_SECRET/);
  });

  it('el error es un Error (rompe el bootstrap, no un warning)', () => {
    expect(() => assertJwtSecrets({} as NodeJS.ProcessEnv)).toThrow(Error);
  });
});
