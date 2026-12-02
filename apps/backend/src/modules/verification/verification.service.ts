import { HttpStatus, Injectable } from '@nestjs/common';
import { VerificationRequest, VerificationTarget } from '@prisma/client';
import { VerificationErrorCode } from '../../common/errors/domain-exception';
import { bogotaToday, fail, notFound, prismaCode } from '../../common/helpers';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuthenticatedUser } from '../auth/auth.guard';
import { CreateVerificationDto } from './verification.controller';

/** Buzón dedicado al que el usuario envía los documentos (destino del mailto:). */
export const INBOX = process.env.GMAIL_INBOX_ADDRESS || 'verificaciones@arriendosbogota.co';

/** Solicitudes que aún esperan documentos o revisión. */
export const OPEN_STATUSES = ['PENDING', 'UNMATCHED_TICKET'] as const;

/** Documentos que pide el plan (RF-07) según el sujeto a verificar. */
const REQUIRED_DOCUMENTS: Record<VerificationTarget, string[]> = {
  USER: [
    'Cédula de ciudadanía (ambas caras)',
    'Certificado laboral o extractos bancarios de los últimos 3 meses',
  ],
  PROPERTY: [
    'Cédula del arrendador o propietario',
    'Certificado de Tradición y Libertad (máximo 30 días) o escritura pública',
    'Recibo de servicio público reciente',
  ],
};

const conflict = (code: VerificationErrorCode, title: string, detail: string) =>
  fail(HttpStatus.CONFLICT, code, title, detail);

@Injectable()
export class VerificationService {
  constructor(private readonly prisma: PrismaService) {}

  async create(user: AuthenticatedUser, dto: CreateVerificationDto) {
    if (user.role === 'TENANT' && dto.target !== 'USER') {
      throw this.notAllowed('Como arrendatario solo puedes verificar tu perfil (target USER).');
    }
    if (user.role === 'LANDLORD' && dto.target !== 'PROPERTY') {
      throw this.notAllowed(
        'El arrendador verifica cada inmueble (target PROPERTY), no su perfil.',
      );
    }
    const propertyId = dto.target === 'PROPERTY' ? dto.propertyId : null;

    if (propertyId === null) {
      if (user.verified) {
        throw conflict(
          VerificationErrorCode.VERIFICATION_ALREADY_VERIFIED,
          'Ya verificado',
          'Tu perfil ya está verificado.',
        );
      }
    } else {
      const property = await this.prisma.property.findUnique({ where: { id: propertyId } });
      if (!property || property.landlordId !== user.id)
        throw notFound('El inmueble no existe o no es tuyo.');
      if (property.verified) {
        throw conflict(
          VerificationErrorCode.VERIFICATION_ALREADY_VERIFIED,
          'Ya verificado',
          'Este inmueble ya está verificado.',
        );
      }
    }

    const open = await this.prisma.verificationRequest.findFirst({
      where: { requesterId: user.id, propertyId, status: { in: [...OPEN_STATUSES] } },
    });
    if (open) {
      throw conflict(
        VerificationErrorCode.VERIFICATION_REQUEST_ALREADY_OPEN,
        'Solicitud en curso',
        `Ya tienes la solicitud ${open.ticketCode} abierta. Envía los documentos con ese radicado.`,
      );
    }

    // Radicado VER-YYYY-NNNNN: consecutivo por año (de Bogotá). ticket_code es único en la BD;
    // si otra solicitud tomó el mismo número al mismo tiempo, se reintenta con el siguiente.
    const prefix = `VER-${bogotaToday().slice(0, 4)}-`;
    for (let attempt = 1; ; attempt++) {
      const last = await this.prisma.verificationRequest.findFirst({
        where: { ticketCode: { startsWith: prefix } },
        orderBy: { ticketCode: 'desc' },
      });
      const next = last ? Number(last.ticketCode.slice(-5)) + 1 : 1;
      try {
        const created = await this.prisma.verificationRequest.create({
          data: {
            ticketCode: prefix + String(next).padStart(5, '0'),
            requesterId: user.id,
            target: dto.target,
            propertyId,
            status: 'PENDING',
          },
        });
        return toView(created, user.email);
      } catch (error) {
        if (prismaCode(error) !== 'P2002' || attempt === 3) throw error;
      }
    }
  }

  private notAllowed(detail: string) {
    return fail(
      HttpStatus.FORBIDDEN,
      VerificationErrorCode.VERIFICATION_TARGET_NOT_ALLOWED,
      'Verificación no permitida',
      detail,
    );
  }
}

function toView(request: VerificationRequest, requesterEmail: string) {
  // El asunto lleva el radicado: es lo que lee el worker de Gmail para asociar el correo.
  const subject = `${request.ticketCode} - Verificación ${request.target === 'USER' ? 'de usuario' : 'de inmueble'}`;
  const body = [
    `Radicado: ${request.ticketCode}`,
    '',
    'Adjunto los siguientes documentos:',
    ...REQUIRED_DOCUMENTS[request.target].map((doc) => `- ${doc}`),
    '',
    'Formatos aceptados: PDF, JPG o PNG de máximo 15 MB cada uno.',
    `Envía este correo desde ${requesterEmail}, el correo de tu cuenta, y no cambies el asunto.`,
  ].join('\n');

  return {
    id: request.id.toString(),
    ticketCode: request.ticketCode,
    target: request.target,
    propertyId: request.propertyId?.toString() ?? null,
    status: request.status,
    submittedAt: request.submittedAt.toISOString(),
    reviewedAt: request.reviewedAt?.toISOString() ?? null,
    rejectionReason: request.rejectionReason,
    documentsReceived: 0,
    requiredDocuments: REQUIRED_DOCUMENTS[request.target],
    mailto: {
      to: INBOX,
      subject,
      body,
      url: `mailto:${INBOX}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`,
    },
  };
}
