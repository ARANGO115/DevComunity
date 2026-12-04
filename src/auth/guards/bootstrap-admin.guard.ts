import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { createHash, timingSafeEqual } from "node:crypto";
import { Request } from "express";

@Injectable()
export class BootstrapAdminGuard implements CanActivate {
  constructor(private readonly config: ConfigService) {}

  canActivate(context: ExecutionContext): boolean {
    const secret = this.config.get<string>("ADMIN_BOOTSTRAP_CODE");
    const code = context.switchToHttp().getRequest<Request>().headers[
      "x-bootstrap-secret"
    ];
    if (!secret || typeof code !== "string" || !/^[0-9a-f]{64}$/.test(code)) {
      throw new UnauthorizedException("Código de inicialización inválido.");
    }

    const expected = createHash("sha256").update(secret).digest();
    const supplied = createHash("sha256").update(code).digest();
    if (!timingSafeEqual(expected, supplied)) {
      throw new UnauthorizedException("Código de inicialización inválido.");
    }
    return true;
  }
}
