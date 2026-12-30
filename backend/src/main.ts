import { ValidationPipe } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import {
  FastifyAdapter,
  type NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { Logger } from 'nestjs-pino';
import { AppModule } from './app.module';
import { appConfig } from './config/app.config';

async function bootstrap() {
  const app = await NestFactory.create<NestFastifyApplication>(
    AppModule,
    new FastifyAdapter(),
    { bufferLogs: true },
  );
  const config = app.get<ConfigType<typeof appConfig>>(appConfig.KEY);

  app.useLogger(app.get(Logger));
  app.setGlobalPrefix('api', { exclude: ['health'] });
  // The default for Fastify is GET, HEAD and POST only, which makes browsers block PATCH and DELETE.
  app.enableCors({
    origin: config.corsOrigins,
    methods: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE'],
  });
  app.useGlobalPipes(
    new ValidationPipe({
      transform: true,
      whitelist: true,
      forbidNonWhitelisted: true,
    }),
  );
  app.enableShutdownHooks();

  const swaggerConfig = new DocumentBuilder()
    .setTitle('CampTam API')
    .setDescription(
      [
        'Email marketing for Tamil Nadu businesses.',
        '',
        'To call protected endpoints, sign in with `POST /api/auth/login` (or register), copy `accessToken`, click **Authorize** and paste it.',
        '',
        'Errors are returned as `{ statusCode, message, error }`, where `message` is a list for validation errors.',
      ].join('\n'),
    )
    .setVersion('0.1')
    .addBearerAuth()
    .addTag('Auth', 'Registration, sign-in and the current user')
    .addTag('Contacts', 'The people a business sends campaigns to')
    .addTag('Health', 'Service status')
    .build();
  SwaggerModule.setup(
    'api/docs',
    app,
    () => SwaggerModule.createDocument(app, swaggerConfig),
    {
      customSiteTitle: 'CampTam API docs',
      swaggerOptions: { persistAuthorization: true },
    },
  );

  await (config.host
    ? app.listen(config.port, config.host)
    : app.listen(config.port));
}

void bootstrap();
