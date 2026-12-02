import { HttpStatus, PipeTransform } from '@nestjs/common';
import { DomainErrorCode } from '@arriendos/api-types';
import { ZodSchema } from 'zod';
import { DomainException } from '../errors/domain-exception';

/** Valida el body con un esquema Zod de packages/api-types. */
export class ZodValidationPipe<T> implements PipeTransform<unknown, T> {
  constructor(private readonly schema: ZodSchema<T>) {}

  transform(value: unknown): T {
    const result = this.schema.safeParse(value);
    if (!result.success) {
      const detail = result.error.issues
        .map((issue) =>
          issue.path.length ? `${issue.path.join('.')}: ${issue.message}` : issue.message,
        )
        .join('; ');
      throw new DomainException(
        HttpStatus.BAD_REQUEST,
        DomainErrorCode.VALIDATION_ERROR,
        'Solicitud inválida',
        detail,
      );
    }
    return result.data;
  }
}
