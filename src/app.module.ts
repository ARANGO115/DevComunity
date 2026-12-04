import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { APP_GUARD } from "@nestjs/core";
import { ThrottlerModule } from "@nestjs/throttler";
import * as Joi from "joi";
import { AuthModule } from "./auth/auth.module";
import { ComentariosModule } from "./comentarios/comentarios.module";
import { RateLimitGuard } from "./common/guards/rate-limit.guard";
import { DatabaseModule } from "./database/database.module";
import { EventsModule } from "./events/events.module";
import { MailModule } from "./mail/mail.module";
import { PublicacionesModule } from "./publicaciones/publicaciones.module";
import { ReaccionesModule } from "./reacciones/reacciones.module";
import { RolesModule } from "./roles/roles.module";
import { UsersModule } from "./users/users.module";

@Module({
  imports: [
    ThrottlerModule.forRoot({
      throttlers: [{ ttl: 60_000, limit: 60, blockDuration: 0 }],
      ipv6SubnetPrefix: 128,
      errorMessage: "Demasiadas peticiones. Inténtalo de nuevo más tarde.",
    }),
    ConfigModule.forRoot({
      isGlobal: true,
      validationSchema: Joi.object({
        PORT: Joi.number().port().default(3000),
        DB_TYPE: Joi.string().valid("mysql").default("mysql"),
        DB_HOST: Joi.string().required(),
        DB_PORT: Joi.number().port().default(3306),
        DB_USERNAME: Joi.string().required(),
        DB_PASSWORD: Joi.string().allow("").required(),
        DB_NAME: Joi.string().required(),
        DB_SYNCHRONIZE: Joi.boolean().default(false),
        DB_LOGGING: Joi.boolean().default(false),
        JWT_SECRET: Joi.string()
          .min(32)
          .invalid("REEMPLAZAR_POR_UN_SECRETO_ALEATORIO")
          .required(),
        JWT_EXPIRES_IN: Joi.string().default("1d"),
        ADMIN_BOOTSTRAP_CODE: Joi.string().pattern(/^[0-9a-f]{64}$/).optional(),
        MAIL_HOST: Joi.string().required(),
        MAIL_PORT: Joi.number().port().default(587),
        MAIL_USER: Joi.string().required(),
        MAIL_PASS: Joi.string().required(),
        MAIL_FROM: Joi.string().email().required(),
      }),
    }),
    DatabaseModule,
    EventsModule,
    MailModule,
    UsersModule,
    RolesModule,
    AuthModule,
    PublicacionesModule,
    ComentariosModule,
    ReaccionesModule,
  ],
  providers: [{ provide: APP_GUARD, useClass: RateLimitGuard }],
})
export class AppModule {}