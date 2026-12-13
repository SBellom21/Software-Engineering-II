import { HttpStatus, Injectable } from '@nestjs/common';
import {
  CreateVerificationRequestDto,
  DomainErrorCode,
  VerificationTarget,
} from '@arriendos/api-types';
import { Prisma, VerificationRequest } from '@prisma/client';
import { DomainException } from '../../common/Exceptions/domain.exception';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuthenticatedUser } from '../auth/auth.guard';

export const INBOX = process.env.GMAIL_INBOX_ADDRESS || 'verificaciones@arriendosbogota.co';
export const OPEN_STATUSES = ['PENDING', 'UNMATCHED_TICKET'] as const;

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

function bogotaYear(now: Date = new Date()): string {
  return new Date(now.getTime() - 5 * 3600 * 1000).toISOString().slice(0, 4);
}

@Injectable()
export class VerificationService {
  constructor(private readonly prisma: PrismaService) {}

  async create(user: AuthenticatedUser, dto: CreateVerificationRequestDto) {
    if (user.role === 'TENANT' && dto.target !== VerificationTarget.USER) {
      throw new DomainException(
        DomainErrorCode.VERIFICATION_TARGET_NOT_ALLOWED,
        'Como arrendatario solo puedes verificar tu perfil (target USER).',
        HttpStatus.FORBIDDEN,
        'Verificación no permitida',
      );
    }

    if (user.role === 'LANDLORD' && dto.target !== VerificationTarget.PROPERTY) {
      throw new DomainException(
        DomainErrorCode.VERIFICATION_TARGET_NOT_ALLOWED,
        'El arrendador verifica cada inmueble (target PROPERTY), no su perfil.',
        HttpStatus.FORBIDDEN,
        'Verificación no permitida',
      );
    }

    const propertyId =
      dto.target === VerificationTarget.PROPERTY ? BigInt(dto.propertyId) : null;

    if (propertyId === null) {
      if (user.verified) {
        throw new DomainException(
          DomainErrorCode.VERIFICATION_ALREADY_VERIFIED,
          'Tu perfil ya está verificado.',
          HttpStatus.CONFLICT,
          'Ya verificado',
        );
      }
    } else {
      const property = await this.prisma.property.findUnique({ where: { id: propertyId } });
      if (!property || property.landlordId !== user.id) {
        throw new DomainException(
          DomainErrorCode.RESOURCE_NOT_FOUND,
          'El inmueble no existe o no es tuyo.',
          HttpStatus.NOT_FOUND,
          'Inmueble no encontrado',
        );
      }
      if (property.verified) {
        throw new DomainException(
          DomainErrorCode.VERIFICATION_ALREADY_VERIFIED,
          'Este inmueble ya está verificado.',
          HttpStatus.CONFLICT,
          'Ya verificado',
        );
      }
    }

    const open = await this.prisma.verificationRequest.findFirst({
      where: { requesterId: user.id, propertyId, status: { in: [...OPEN_STATUSES] } },
    });
    if (open) {
      throw new DomainException(
        DomainErrorCode.VERIFICATION_REQUEST_ALREADY_OPEN,
        `Ya tienes la solicitud ${open.ticketCode} abierta. Envía los documentos con ese radicado.`,
        HttpStatus.CONFLICT,
        'Solicitud en curso',
      );
    }

    const prefix = `VER-${bogotaYear()}-`;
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
        return this.toView(created, user.email, 0);
      } catch (error) {
        if (
          !(error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') ||
          attempt === 3
        ) {
          throw error;
        }
      }
    }
  }

  async listMine(user: AuthenticatedUser) {
    const requests = await this.prisma.verificationRequest.findMany({
      where: { requesterId: user.id },
      orderBy: [{ submittedAt: 'desc' }, { id: 'desc' }],
      include: { _count: { select: { documents: true } } },
    });

    return {
      items: requests.map((req) => this.toView(req, user.email, req._count.documents)),
    };
  }

  private toView(
    request: VerificationRequest,
    requesterEmail: string,
    documentsReceived: number,
  ) {
    const subject = `${request.ticketCode} - Verificación ${
      request.target === 'USER' ? 'de usuario' : 'de inmueble'
    }`;
    const body = [
      `Radicado: ${request.ticketCode}`,
      '',
      'Adjunto los siguientes documentos:',
      ...REQUIRED_DOCUMENTS[request.target as VerificationTarget].map((doc) => `- ${doc}`),
      '',
      'Formatos aceptados: PDF, JPG o PNG de máximo 15 MB cada uno.',
      `Envía este correo desde ${requesterEmail} y no cambies el asunto.`,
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
      documentsReceived,
      requiredDocuments: REQUIRED_DOCUMENTS[request.target as VerificationTarget],
      mailto: {
        to: INBOX,
        subject,
        body,
        url: `mailto:${INBOX}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`,
      },
    };
  }
}
