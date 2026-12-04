import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { LoginSchema, RegisterSchema, SelectRoleSchema } from '@arriendos/api-types';
import { z } from 'zod';
import { ZodValidationPipe } from '../../common/Pipes/zod-validation.pipe';
import { AuthService } from './auth.service';

const oneCredential = (dto: { password?: string; googleIdToken?: string }) =>
  !!dto.password !== !!dto.googleIdToken;
const oneCredentialError = {
  message: 'Envía exactamente uno: password o googleIdToken',
  path: ['password'],
};

const RegisterBody = RegisterSchema.refine(oneCredential, oneCredentialError);
const LoginBody = LoginSchema.refine(oneCredential, oneCredentialError);
const RefreshBody = z.object({ refreshToken: z.string().min(20).max(200) });

export type RegisterDto = z.infer<typeof RegisterBody>;
export type LoginDto = z.infer<typeof LoginBody>;
export type SelectRoleDto = z.infer<typeof SelectRoleSchema>;

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Post('register')
  @ApiOperation({ summary: 'Registro con rol previo (BR-02), >= 18 años (BR-27) y unicidad email+rol (BR-29)' })
  register(@Body(new ZodValidationPipe(RegisterBody)) dto: RegisterDto) {
    return this.auth.register(dto);
  }

  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Login email+password o Google; si hay 2 roles retorna AccountSelectionToken' })
  login(@Body(new ZodValidationPipe(LoginBody)) dto: LoginDto) {
    return this.auth.login(dto);
  }

  @Post('select-role')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Canjea AccountSelectionToken por tokens del rol elegido' })
  selectRole(@Body(new ZodValidationPipe(SelectRoleSchema)) dto: SelectRoleDto) {
    return this.auth.selectRole(dto);
  }

  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Rotación de refresh token con detección de reúso' })
  refresh(@Body(new ZodValidationPipe(RefreshBody)) dto: z.infer<typeof RefreshBody>) {
    return this.auth.refresh(dto.refreshToken);
  }

  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Revoca la familia del refresh token' })
  logout(@Body(new ZodValidationPipe(RefreshBody)) dto: z.infer<typeof RefreshBody>) {
    return this.auth.logout(dto.refreshToken);
  }
}
