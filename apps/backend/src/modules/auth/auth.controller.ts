import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { LoginSchema, RegisterSchema, SelectRoleSchema } from '@arriendos/api-types';
import { z } from 'zod';
import { validate } from '../../common/helpers';
import { AuthService } from './auth.service';

/** Contratos de packages/api-types + regla de backend: exactamente una credencial (password o Google). */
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
  register(@Body(validate(RegisterBody)) dto: RegisterDto) {
    return this.auth.register(dto);
  }

  @Post('login')
  @HttpCode(HttpStatus.OK)
  login(@Body(validate(LoginBody)) dto: LoginDto) {
    return this.auth.login(dto);
  }

  @Post('select-role')
  @HttpCode(HttpStatus.OK)
  selectRole(@Body(validate(SelectRoleSchema)) dto: SelectRoleDto) {
    return this.auth.selectRole(dto);
  }

  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  refresh(@Body(validate(RefreshBody)) dto: z.infer<typeof RefreshBody>) {
    return this.auth.refresh(dto.refreshToken);
  }

  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  logout(@Body(validate(RefreshBody)) dto: z.infer<typeof RefreshBody>) {
    return this.auth.logout(dto.refreshToken);
  }
}
