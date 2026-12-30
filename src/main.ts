import { NestFactory } from '@nestjs/core';
import { ExpressAdapter } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { useContainer } from 'class-validator';
import cookieParser from 'cookie-parser';
import express, { json, urlencoded } from 'express';
import { Logger } from 'pino-nestjs';
import 'reflect-metadata';
import { version as swaggerUiVersion } from 'swagger-ui-dist/package.json';
import { AppModule, openApiRoute } from './app.module';
import { corsAllowedOrigins, isDev, isVercel, port, serverPrefix, ssoEnabled, swaggerEnabled, useRedis } from './common/consts/env';
import { staticTokenHeader } from './common/consts/headers';
import { ErrorDto } from './common/dto/response/error-dto-mixin.dto';
import { SocketEventDto } from './socket/dto/socket-event.dto';
import { RedisAdapter } from './socket/redis.adapter';

const server = express()

async function bootstrap() {
  const app = await NestFactory.create(
    AppModule,
    new ExpressAdapter(server),
    {
      logger: ['verbose'],
      bufferLogs: true,
      cors: {
        credentials: true,
        ...(isDev && ssoEnabled && {
          origin: (origin, callback) => callback(null, origin ?? false)
        }),
        ...(corsAllowedOrigins.length > 0 && {
          origin: corsAllowedOrigins
        })
      }
    }
  );

  app.useLogger(app.get(Logger));
  app.setGlobalPrefix(serverPrefix);

  if (swaggerEnabled) {
    const config = new DocumentBuilder()
      .setTitle('Vector')
      .setDescription('The Vector API')
      .setVersion('1.0')
      .addServer(`/${serverPrefix}`)
      .addCookieAuth('ssoUser')
      .addBearerAuth()
      .addApiKey({
        type: 'apiKey',
        name: staticTokenHeader,
        in: 'header',
      }, staticTokenHeader)
      .addSecurityRequirements(staticTokenHeader)
      .build();

    const document = SwaggerModule.createDocument(app, config, {
      ignoreGlobalPrefix: true,
      autoTagControllers: true,
      extraModels: [
        ErrorDto,
        SocketEventDto,
      ]
    });

    const swaggerUiCdn = `https://cdn.jsdelivr.net/npm/swagger-ui-dist@${swaggerUiVersion}`;

    SwaggerModule.setup(openApiRoute, app, document, {
      useGlobalPrefix: true,
      jsonDocumentUrl: `${openApiRoute}/json`,
      ...(isVercel && {
        customCssUrl: `${swaggerUiCdn}/swagger-ui.css`,
        customJs: [
          `${swaggerUiCdn}/swagger-ui-bundle.js`,
          `${swaggerUiCdn}/swagger-ui-standalone-preset.js`,
        ],
        customfavIcon: `${swaggerUiCdn}/favicon-32x32.png`,
      })
    });
  }

  app.use(cookieParser())

  app.use(json({ limit: '10mb' }));
  app.use(urlencoded({ extended: true, limit: '10mb' }));

  if (useRedis) {
    const redisAdapter = new RedisAdapter(app)
    await redisAdapter.connect()
    app.useWebSocketAdapter(redisAdapter)
  }

  useContainer(app.select(AppModule), { fallbackOnErrors: true });

  await app.listen(Number(port));

  console.log(`Application is running on: http://localhost:${port}`);
}

bootstrap().catch((err) => {
  console.error(err);
  throw err;
});

export default server;