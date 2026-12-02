import { HttpStatus } from '@nestjs/common';
import { DomainErrorCode } from '@arriendos/api-types';
import { Prisma } from '@prisma/client';
import { z, ZodSchema, ZodTypeAny } from 'zod';
import { DomainException } from './errors/domain-exception';
import { ZodValidationPipe } from './pipes/zod-validation.pipe';

/** Utilidades compartidas por los módulos de Edwin (R1-R5). */

type ErrorCode = ConstructorParameters<typeof DomainException>[1];

/** Crea el error de dominio que ProblemDetailsFilter convierte en respuesta JSON. */
export function fail(status: HttpStatus, code: ErrorCode, title: string, detail: string) {
  return new DomainException(status, code, title, detail);
}

export function notFound(detail: string) {
  return fail(HttpStatus.NOT_FOUND, DomainErrorCode.RESOURCE_NOT_FOUND, 'No encontrado', detail);
}

/** Pipe de validación Zod que admite esquemas con transformación (string → bigint, defaults...). */
export function validate<S extends ZodTypeAny>(schema: S) {
  return new ZodValidationPipe<z.output<S>>(schema as unknown as ZodSchema<z.output<S>>);
}

/** Id numérico que llega como string (URL/query) o número y se usa como bigint. */
export const BigIntId = z
  .union([
    z.string().regex(/^[1-9]\d{0,17}$/, 'Debe ser un id numérico'),
    z.number().int().positive(),
  ])
  .transform((value) => BigInt(value));

/** 'YYYY-MM-DD' → Date a medianoche UTC. null si la fecha no existe (p. ej. 2026-02-30). */
export function parseIsoDate(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value) ? date : null;
}

/** Fecha de calendario 'YYYY-MM-DD' validada en Zod. */
export const IsoDate = z.string().transform((value, ctx) => {
  const date = parseIsoDate(value);
  if (!date) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Debe ser una fecha YYYY-MM-DD válida' });
    return z.NEVER;
  }
  return date;
});

/** Hoy en Bogotá como 'YYYY-MM-DD' (UTC-5 fijo, Colombia no tiene horario de verano). */
export function bogotaToday(now: Date = new Date()): string {
  return new Date(now.getTime() - 5 * 3600 * 1000).toISOString().slice(0, 10);
}

/**
 * BR-33: las cuentas TENANT y LANDLORD de una misma persona comparten correo o googleId (BR-29).
 * Se usa para impedir que alguien interactúe con sus propios inmuebles.
 */
export function isSameIdentity(
  a: { email: string; googleId: string | null },
  b: { email: string; googleId: string | null },
): boolean {
  return (
    a.email.toLowerCase() === b.email.toLowerCase() || (!!a.googleId && a.googleId === b.googleId)
  );
}

/** Código de error de Prisma (P2002 = único violado, P2034 = conflicto de transacción). */
export function prismaCode(error: unknown): string | null {
  return error instanceof Prisma.PrismaClientKnownRequestError ? error.code : null;
}
