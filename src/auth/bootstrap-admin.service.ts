import {
  BadRequestException,
  ConflictException,
  Injectable,
  InternalServerErrorException,
} from "@nestjs/common";
import * as bcrypt from "bcrypt";
import { DataSource, QueryFailedError } from "typeorm";
import { UserRole } from "../common/enums/user-role.enum";
import { Role } from "../roles/entities/role.entity";
import { User } from "../users/entities/user.entity";
import { RegisterDto } from "./dto/register.dto";
import { AdminBootstrap } from "./entities/admin-bootstrap.entity";
import { PublicUser } from "./auth.service";

@Injectable()
export class BootstrapAdminService {
  constructor(private readonly dataSource: DataSource) {}

  async create(dto: RegisterDto): Promise<PublicUser> {
    if (Buffer.byteLength(dto.password, "utf8") > 72) {
      throw new BadRequestException(
        "La contraseña no puede superar los 72 bytes UTF-8.",
      );
    }
    const passwordHash = await bcrypt.hash(dto.password, 12);
    try {
      return await this.dataSource.transaction(async (manager) => {
        const state = await manager.getRepository(AdminBootstrap).findOne({
          where: { id: 1 },
          lock: { mode: "pessimistic_write" },
        });
        if (!state) {
          throw new InternalServerErrorException(
            "Falta el estado de inicialización de administrador.",
          );
        }
        if (state.usedAt) {
          throw new ConflictException(
            "La inicialización de administrador ya fue utilizada.",
          );
        }
        const users = manager.getRepository(User);
        if (await users.exist({ where: { role: { name: UserRole.ADMIN } } })) {
          throw new ConflictException("Ya existe un administrador.");
        }
        const email = dto.email.trim().toLowerCase();
        if (await users.exist({ where: { email } })) {
          throw new ConflictException(
            "El correo electrónico ya está registrado.",
          );
        }
        const role = await manager
          .getRepository(Role)
          .findOneBy({ name: UserRole.ADMIN });
        if (!role) {
          throw new InternalServerErrorException(
            "El rol ADMIN no está configurado.",
          );
        }
        const user = await users.save(
          users.create({
            name: dto.name.trim(),
            email,
            passwordHash,
            role,
          }),
        );
        state.usedAt = new Date();
        await manager.getRepository(AdminBootstrap).save(state);
        return {
          id: user.id,
          name: user.name,
          email: user.email,
          role: UserRole.ADMIN,
        };
      });
    } catch (error: unknown) {
      if (
        error instanceof QueryFailedError &&
        typeof error.driverError === "object" &&
        error.driverError !== null &&
        "code" in error.driverError &&
        error.driverError.code === "ER_DUP_ENTRY"
      ) {
        throw new ConflictException(
          "El correo electrónico ya está registrado.",
        );
      }
      throw error;
    }
  }
}
