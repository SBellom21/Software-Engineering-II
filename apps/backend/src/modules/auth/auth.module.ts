import { Global, Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { AdminAuthController } from './admin-auth.controller';
import { AdminMfaGuard } from './admin-auth.guard';
import { AuthController } from './auth.controller';
import { JwtAuthGuard, RolesGuard } from './auth.guard';
import { AuthService, secret } from './auth.service';

@Global()
@Module({
  imports: [
    JwtModule.registerAsync({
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
  controllers: [AuthController, AdminAuthController],
  providers: [AuthService, JwtAuthGuard, RolesGuard, AdminMfaGuard],
  exports: [JwtModule, AuthService, JwtAuthGuard, RolesGuard, AdminMfaGuard],
})
export class AuthModule {}
