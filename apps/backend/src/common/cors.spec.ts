import { corsOptions, DEV_CORS_ORIGIN, parseCorsOrigins } from './cors';

describe('parseCorsOrigins', () => {
  it('devuelve vacío si no hay variable', () => {
    expect(parseCorsOrigins(undefined)).toEqual([]);
    expect(parseCorsOrigins('')).toEqual([]);
    expect(parseCorsOrigins('  ,,  ')).toEqual([]);
  });

  it('recorta y conserva el orden de la lista separada por comas', () => {
    expect(parseCorsOrigins(' http://a.co , http://b.co')).toEqual([
      'http://a.co',
      'http://b.co',
    ]);
  });

  it('descarta duplicados, vacíos y el comodín *', () => {
    expect(parseCorsOrigins('http://a.co,http://a.co,*,http://b.co')).toEqual([
      'http://a.co',
      'http://b.co',
    ]);
  });
});

describe('corsOptions', () => {
  it('fuera de producción usa http://localhost:8081 por defecto', () => {
    expect(corsOptions({}).origin).toEqual([DEV_CORS_ORIGIN]);
    expect(corsOptions({ NODE_ENV: 'development' }).origin).toEqual([
      DEV_CORS_ORIGIN,
    ]);
    expect(corsOptions({ NODE_ENV: 'test', CORS_ORIGINS: '' }).origin).toEqual(
      [DEV_CORS_ORIGIN],
    );
  });

  it('CORS_ORIGINS manda sobre el valor por defecto', () => {
    const options = corsOptions({
      NODE_ENV: 'development',
      CORS_ORIGINS: 'http://app.example, http://localhost:8081',
    });
    expect(options.origin).toEqual(['http://app.example', 'http://localhost:8081']);
  });

  it('en producción sin variable CORS queda deshabilitado', () => {
    expect(corsOptions({ NODE_ENV: 'production' })).toEqual({
      origin: false,
    });
  });

  it('en producción solo permite lo declarado, nunca *', () => {
    expect(corsOptions({ NODE_ENV: 'production', CORS_ORIGINS: '*' })).toEqual({
      origin: false,
    });
    expect(
      corsOptions({ NODE_ENV: 'production', CORS_ORIGINS: 'https://app.example' }).origin,
    ).toEqual(['https://app.example']);
  });

  it('declara método y cabeceras del preflight', () => {
    const options = corsOptions({ CORS_ORIGINS: 'http://localhost:8081' });
    expect(options.methods).toContain('OPTIONS');
    expect(options.allowedHeaders).toContain('Authorization');
  });
});
