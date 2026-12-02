import { Body, Controller, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { BigIntId, validate } from '../../common/helpers';
import { Auth, AuthenticatedUser, CurrentUser } from '../auth/auth.guard';
import { VerificationService } from './verification.service';

/** TENANT verifica su perfil (USER); LANDLORD verifica un inmueble suyo (PROPERTY). */
const CreateBody = z.discriminatedUnion('target', [
  z.object({ target: z.literal('USER') }).strict(),
  z.object({ target: z.literal('PROPERTY'), propertyId: BigIntId }).strict(),
]);

export type CreateVerificationDto = z.infer<typeof CreateBody>;

@ApiTags('Verification')
@Controller('users/me/verification-requests')
export class VerificationController {
  constructor(private readonly service: VerificationService) {}

  /** POST /users/me/verification-requests: genera el radicado VER-YYYY-NNNNN y el enlace mailto:. */
  @Post()
  @Auth('TENANT', 'LANDLORD')
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body(validate(CreateBody)) dto: CreateVerificationDto,
  ) {
    return this.service.create(user, dto);
  }
}
