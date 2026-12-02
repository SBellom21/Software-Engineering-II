import { HttpException, HttpStatus } from '@nestjs/common';
import { DomainErrorCode } from '@arriendos/api-types';
export class DomainException extends HttpException {
  constructor(
    code: DomainErrorCode,
    detail: string,
    status: HttpStatus = HttpStatus.UNPROCESSABLE_ENTITY,
    title = 'Regla de negocio incumplida',
  ) {
    super(
      {
        code,
        title,
        detail,
      },
      status,
    );
  }
}