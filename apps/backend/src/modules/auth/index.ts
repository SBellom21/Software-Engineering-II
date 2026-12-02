/** API pública del módulo auth para el resto del backend (Tomás). */
export { AuthModule } from './auth.module';
export { AuthService } from './auth.service';
export { Auth, CurrentUser, JwtAuthGuard, Roles, RolesGuard } from './auth.guard';
export type { AuthenticatedUser } from './auth.guard';
