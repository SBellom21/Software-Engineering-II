import { HttpStatus, PipeTransform } from '@nestjs/common';
import { DomainErrorCode } from '@arriendos/api-types';
import { ZodSchema } from 'zod';
import { DomainException } from '../Exceptions/domain.exception';


export class ZodValidationPipe<T> implements PipeTransform {
  constructor(private readonly schema: ZodSchema<T>) {}

  transform(value: unknown): T {
    const result = this.schema.safeParse(value);
    if (!result.success) {
      const issues = result.error.issues
        .map((issue) => `${issue.path.join('.') || 'body'}: ${issue.message}`)
        .join('; ');

      throw new DomainException(
        DomainErrorCode.VALIDATION_ERROR,
        issues,
        HttpStatus.BAD_REQUEST,
        'Error de validación',
      );
    }

    return result.data;
  }
}