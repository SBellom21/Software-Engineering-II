/**
 * API pública del módulo auth.
 * Los demás módulos importan SOLO desde aquí (nunca rutas internas como
 * ./jwt-auth.guard o ./auth.service) — regla de AGENTS.md.
 */
export { AuthModule } from './auth.module';
export { assertJwtSecrets } from './jwt-env';
export { JwtAuthGuard } from './jwt-auth.guard';
export { ROLES_KEY, Roles } from './roles.decorator';
export { RolesGuard } from './roles.guard';
