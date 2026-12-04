import { ValidationPipe } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { NestFactory } from "@nestjs/core";
import { NestExpressApplication } from "@nestjs/platform-express";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import { join } from "node:path";
import { AppModule } from "./app.module";
import { createCorsOptionsDelegate } from "./cors.config";

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  app.useStaticAssets(join(__dirname, "..", "public", "ws-demo"), {
    prefix: "/ws-demo",
  });
  
  app.enableCors(
    createCorsOptionsDelegate(app.get(ConfigService).get<string>("CORS_ORIGINS")),
  );
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  const swaggerConfig = new DocumentBuilder()
    .setTitle("DevCommunity API")
    .setDescription("API de usuarios, autenticación y autorización")
    .setVersion("1.0")
    .addBearerAuth()
    .build();
  SwaggerModule.setup(
    "api/docs",
    app,
    SwaggerModule.createDocument(app, swaggerConfig),
  );

  await app.listen(process.env.PORT ?? 3000);

  const url = (await app.getUrl()).replace("[::1]", "localhost");
  console.log(`La API está corriendo en: ${url}`);
}

void bootstrap();
