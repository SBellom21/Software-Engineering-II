import type { CorsOptions } from '@nestjs/common/interfaces/external/cors-options.interface';

/** Origen por defecto de Expo web (Metro) fuera de producción. */
export const DEV_CORS_ORIGIN = 'http://localhost:8081';

/** Lista mínima de variables que corsOptions lee del entorno. */
export interface CorsEnv {
  NODE_ENV?: string;
  CORS_ORIGINS?: string;
}

/**
 * CORS_ORIGINS = lista separada por comas. Recorta, descarta vacíos, duplicados
 * y cualquier comodín (`*`): nunca se devuelve un origen abierto.
 */
export function parseCorsOrigins(raw: string | undefined): string[] {
  if (!raw) {
    return [];
  }
  const origins: string[] = [];
  for (const part of raw.split(',')) {
    const origin = part.trim();
    if (!origin || origin === '*' || origins.includes(origin)) {
      continue;
    }
    origins.push(origin);
  }
  return origins;
}

/**
 * Opciones de CORS como función pura de las variables de entorno.
 * - Sin CORS_ORIGINS y NODE_ENV !== 'production' → http://localhost:8081.
 * - Sin CORS_ORIGINS en producción → CORS deshabilitado (origin: false).
 * - Nunca usa comodín: la lista es exacta o está vacía.
 */
export function corsOptions(env: CorsEnv): CorsOptions {
  const configured = parseCorsOrigins(env.CORS_ORIGINS);
  const origins =
    configured.length > 0
      ? configured
      : env.NODE_ENV === 'production'
        ? []
        : [DEV_CORS_ORIGIN];

  if (origins.length === 0) {
    return { origin: false };
  }

  return {
    origin: origins,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
    maxAge: 600,
  };
}
