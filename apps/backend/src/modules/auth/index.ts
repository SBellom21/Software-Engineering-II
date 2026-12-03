/**
 * API pública del módulo auth.
 * Los demás módulos importan SOLO desde aquí (nunca rutas internas como
 * ./jwt-auth.guard o ./auth.service) — regla de AGENTS.md.
 */
export { JwtAuthGuard } from './jwt-auth.guard';
export { Roles } from './roles.decorator';
export { RolesGuard } from './roles.guard';
