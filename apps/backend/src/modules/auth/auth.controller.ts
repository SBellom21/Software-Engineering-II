import { Body, Controller, HttpCode, HttpStatus, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  LoginDto,
  LoginSchema,
  LogoutDto,
  LogoutSchema,
  RefreshDto,
  RefreshSchema,
  RegisterDto,
  RegisterSchema,
} from '@arriendos/api-types';
import { AuthUser, CurrentUser, ZodValidationPipe } from '../interactions';
import { AuthService } from './auth.service';
import { JwtAuthGuard } from './jwt-auth.guard';

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Post('register')
  @ApiOperation({ summary: 'Registro con rol previo (BR-02), bcrypt y unicidad email+rol (BR-01/BR-29)' })
  register(@Body(new ZodValidationPipe(RegisterSchema)) dto: RegisterDto) {
    return this.auth.register(dto);
  }

  @Post('login')
  @ApiOperation({
    summary: 'Login email+contraseña+rol; error idéntico si no existe la cuenta o la contraseña falla',
  })
  login(@Body(new ZodValidationPipe(LoginSchema)) dto: LoginDto) {
    return this.auth.login(dto);
  }

  @Post('refresh')
  @ApiOperation({ summary: 'Rotación del refresh token (hash en DB, revoca el anterior en cada uso)' })
  refresh(@Body(new ZodValidationPipe(RefreshSchema)) dto: RefreshDto) {
    return this.auth.refresh(dto);
  }

  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({
    summary:
      'Revoca el refresh token del body; idempotente y opaca (204 siempre, no revela si existía)',
  })
  async logout(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(LogoutSchema)) dto: LogoutDto,
  ): Promise<void> {
    await this.auth.logout(dto, user.id);
  }
}
