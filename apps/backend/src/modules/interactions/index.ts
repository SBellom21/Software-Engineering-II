/**
 * API pública del módulo interactions.
 * Los demás módulos importan SOLO desde aquí (nunca rutas internas como
 * ./auth/... o ./interactions.service) — regla de AGENTS.md.
 */
export { XUserIdGuard, type AuthUser } from './auth/x-user-id.guard';
export { CurrentUser } from './auth/current-user.decorator';
export { ZodValidationPipe } from './zod-validation.pipe';
