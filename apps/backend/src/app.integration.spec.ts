import { HttpStatus, INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { ProblemDetailsFilter } from './common/filters/problem-details.filter';
import { HealthController } from './common/health/health.controller';
import { PrismaService } from './common/prisma/prisma.service';
import { AuthController } from './modules/auth/auth.controller';
import { AuthService } from './modules/auth/auth.service';
import { JwtService } from '@nestjs/jwt';

describe('Backend HTTP Integration (Supertest + RFC 9457)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    process.env.JWT_ACCESS_SECRET = 'a'.repeat(32);
    process.env.JWT_SELECTION_SECRET = 'b'.repeat(32);

    const moduleRef = await Test.createTestingModule({
      controllers: [HealthController, AuthController],
      providers: [
        AuthService,
        { provide: JwtService, useValue: new JwtService({ secret: 'a'.repeat(32) }) },
        {
          provide: PrismaService,
          useValue: {
            $queryRaw: jest.fn().mockResolvedValue([{ '?column?': 1 }]),
            user: { findMany: jest.fn().mockResolvedValue([]) },
          },
        },
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalFilters(new ProblemDetailsFilter());
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('GET /api/v1/health y /ready responden 200', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/health').expect(200);
    expect(res.body.status).toBe('ok');

    const ready = await request(app.getHttpServer()).get('/api/v1/health/ready').expect(200);
    expect(ready.body.status).toBe('ready');
  });

  it('POST /api/v1/auth/register devuelve RFC 9457 ProblemDetails si falta body', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({ email: 'malo' })
      .expect(HttpStatus.BAD_REQUEST);

    expect(res.headers['content-type']).toContain('application/problem+json');
    expect(res.body.code).toBe('VALIDATION_ERROR');
    expect(typeof res.body.traceId).toBe('string');
  });

  it('POST /api/v1/auth/register rechaza menor de edad (BR-27) con 422', async () => {
    const currentYear = new Date().getUTCFullYear();
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        role: 'TENANT',
        fullName: 'Menor Integration',
        email: 'menor@test.co',
        birthDate: `${currentYear - 16}-05-10`,
        password: 'Password123!',
        privacyPolicyVersion: 'v1.0',
      })
      .expect(HttpStatus.UNPROCESSABLE_ENTITY);

    expect(res.body.code).toBe('BR_27_UNDERAGE_USER');
  });
});
