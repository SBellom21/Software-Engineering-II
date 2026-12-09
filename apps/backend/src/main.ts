import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import { Logger } from 'nestjs-pino';
import { AppModule } from './app.module';
import { corsOptions } from './common/cors';
import { ProblemDetailsFilter } from './common/filters/problem-details.filter';
import { assertJwtSecrets } from './modules/auth';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, { bufferLogs: true });

  app.useLogger(app.get(Logger));
  app.use(helmet());
  app.enableCors(corsOptions(process.env));
  app.setGlobalPrefix('api/v1');
  app.useGlobalFilters(new ProblemDetailsFilter());

  const swaggerConfig = new DocumentBuilder()
    .setTitle('Arriendos Bogotá D.C. API')
    .setDescription('API REST del Monolito Modular para plataforma móvil de arrendamientos')
    .setVersion('1.0.0')
    .addBearerAuth()
    .build();

  const document = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup('api/docs', app, document);

  const port = process.env.PORT ? Number(process.env.PORT) : 3000;
  await app.listen(port);
}

// Sin secretos JWT no arranca: lanza Error (exit ≠ 0) nombrando la variable faltante.
assertJwtSecrets();

void bootstrap();
