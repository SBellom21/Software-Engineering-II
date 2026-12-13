import { Controller, Get, HttpStatus, ServiceUnavailableException } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { DomainErrorCode } from '@arriendos/api-types';
import { PrismaService } from '../prisma/prisma.service';

@ApiTags('Health')
@Controller('health')
export class HealthController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  @ApiOperation({ summary: 'Healthcheck general (RNF-04)' })
  check() {
    return {
      status: 'ok',
      service: 'arriendos-backend',
      timestamp: new Date().toISOString(),
    };
  }

  @Get('live')
  @ApiOperation({ summary: 'Liveness probe' })
  live() {
    return { status: 'live' };
  }

  @Get('ready')
  @ApiOperation({ summary: 'Readiness probe con verificación real de PostgreSQL' })
  async ready() {
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      return { status: 'ready', database: 'up' };
    } catch {
      throw new ServiceUnavailableException({
        code: DomainErrorCode.INTERNAL_ERROR,
        title: 'Base de datos no disponible',
        detail: 'No fue posible ejecutar SELECT 1 en PostgreSQL.',
        status: HttpStatus.SERVICE_UNAVAILABLE,
      });
    }
  }
}
