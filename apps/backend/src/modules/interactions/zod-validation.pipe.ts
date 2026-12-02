import { HttpException, HttpStatus, Injectable, PipeTransform } from '@nestjs/common';
import { DomainErrorCode } from '@arriendos/api-types';
import { ZodSchema } from 'zod';

/**
 * Valida con los esquemas Zod de @arriendos/api-types (única librería de
 * validación permitida). No hay ValidationPipe global en el proyecto.
 * TODO: mover a src/common cuando exista infraestructura compartida de validación.
 */
@Injectable()
export class ZodValidationPipe implements PipeTransform {
  constructor(private readonly schema: ZodSchema) {}

  transform(value: unknown): unknown {
    const result = this.schema.safeParse(value);
    if (!result.success) {
      const detail = result.error.issues
        .map((issue) => `${issue.path.join('.') || 'body'}: ${issue.message}`)
        .join('; ');
      throw new HttpException(
        {
          title: 'Solicitud inválida',
          detail,
          code: DomainErrorCode.VALIDATION_ERROR,
        },
        HttpStatus.BAD_REQUEST,
      );
    }
    return result.data;
  }
}
