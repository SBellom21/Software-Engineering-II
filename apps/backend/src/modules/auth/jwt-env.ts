const REQUIRED_SECRETS = ['JWT_ACCESS_SECRET', 'JWT_REFRESH_SECRET'] as const;

/**
 * Falla el arranque (antes de crear la app de Nest) si falta algún secreto JWT.
 * No hay valores por defecto en el código: se toman solo del entorno.
 */
export function assertJwtSecrets(env: NodeJS.ProcessEnv = process.env): void {
  const missing = REQUIRED_SECRETS.filter((name) => !env[name]?.trim());
  if (missing.length > 0) {
    throw new Error(
      `Faltan variables de entorno obligatorias para arrancar: ${missing.join(', ')}. ` +
        'Copia .env.example a .env y define valores (no hay secretos por defecto en el código).',
    );
  }
}
