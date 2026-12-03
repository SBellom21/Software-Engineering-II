import { Global, Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { AuthController } from './auth.controller';
import { JwtAuthGuard, RolesGuard } from './auth.guard';
import { AuthService, secret } from './auth.service';

/**
 * R1: registro, login, selección de rol, refresh y logout.
 * Es global para que cualquier módulo use @Auth()/@CurrentUser() sin importarlo.
 */
@Global()
@Module({
  imports: [
    JwtModule.registerAsync({
      // Falla al arrancar si faltan los secretos (fallar rápido con un mensaje claro).
      useFactory: () => {
        secret('JWT_SELECTION_SECRET');
        return {
          secret: secret('JWT_ACCESS_SECRET'),
          signOptions: { issuer: 'arriendos-backend', algorithm: 'HS256' },
          verifyOptions: { issuer: 'arriendos-backend', algorithms: ['HS256'] },
        };
      },
    }),
  ],
  controllers: [AuthController],
  providers: [AuthService, JwtAuthGuard, RolesGuard],
  exports: [JwtModule, AuthService, JwtAuthGuard, RolesGuard],
})
export class AuthModule {}
