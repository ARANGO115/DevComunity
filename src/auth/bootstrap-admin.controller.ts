import { Body, Controller, Post, UseGuards } from "@nestjs/common";
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiHeader,
  ApiOperation,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
} from "@nestjs/swagger";
import { Throttle } from "@nestjs/throttler";
import { BootstrapAdminService } from "./bootstrap-admin.service";
import { PublicUser } from "./auth.service";
import { RegisterDto } from "./dto/register.dto";
import { BootstrapAdminGuard } from "./guards/bootstrap-admin.guard";

@ApiTags("auth")
@Controller("auth")
export class BootstrapAdminController {
  constructor(private readonly bootstrapAdminService: BootstrapAdminService) {}

  @Post("bootstrap-admin")
  @UseGuards(BootstrapAdminGuard)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ApiHeader({
    name: "x-bootstrap-secret",
    required: true,
    description: "Código ADMIN_BOOTSTRAP_CODE configurado en el servidor.",
    schema: { type: "string", format: "password" },
  })
  @ApiOperation({
    summary: "Inicializar una sola vez el primer administrador",
    description:
      "Introduce el valor de ADMIN_BOOTSTRAP_CODE en x-bootstrap-secret. Una vez creado el administrador, elimina el código del entorno.",
  })
  @ApiCreatedResponse({
    description: "Primer administrador creado sin devolver credenciales.",
  })
  @ApiBadRequestResponse({ description: "Los datos enviados no son válidos." })
  @ApiUnauthorizedResponse({
    description: "Código de inicialización inválido o desactivado.",
  })
  @ApiConflictResponse({
    description:
      "La inicialización ya fue utilizada, existe un administrador o el correo está registrado.",
  })
  @ApiTooManyRequestsResponse({ description: "Demasiadas peticiones." })
  create(@Body() dto: RegisterDto): Promise<PublicUser> {
    return this.bootstrapAdminService.create(dto);
  }
}
