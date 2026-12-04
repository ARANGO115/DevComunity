import {
  ConflictException,
  ExecutionContext,
  UnauthorizedException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import * as bcrypt from "bcrypt";
import { DataSource } from "typeorm";
import { BootstrapAdminService } from "../src/auth/bootstrap-admin.service";
import { AdminBootstrap } from "../src/auth/entities/admin-bootstrap.entity";
import { BootstrapAdminGuard } from "../src/auth/guards/bootstrap-admin.guard";
import { UserRole } from "../src/common/enums/user-role.enum";
import { Role } from "../src/roles/entities/role.entity";
import { User } from "../src/users/entities/user.entity";

describe("BootstrapAdminGuard", () => {
  const code = "a".repeat(64);
  const guard = new BootstrapAdminGuard({
    get: () => code,
  } as unknown as ConfigService);
  const context = (code?: string) =>
    ({
      switchToHttp: () => ({
        getRequest: () => ({ headers: { "x-bootstrap-secret": code } }),
      }),
    }) as ExecutionContext;

  it("accepts only the configured bootstrap header code", () => {
    expect(guard.canActivate(context(code))).toBe(true);
    expect(() =>
      guard.canActivate(context("b".repeat(64))),
    ).toThrow(UnauthorizedException);
    expect(() => guard.canActivate(context())).toThrow(UnauthorizedException);
    expect(() => guard.canActivate(context(`Bearer ${code}`))).toThrow(UnauthorizedException);
  });

  it("rejects requests when the feature is not configured", () => {
    const disabled = new BootstrapAdminGuard({
      get: () => undefined,
    } as unknown as ConfigService);
    expect(() => disabled.canActivate(context(code))).toThrow(
      UnauthorizedException,
    );
  });
});

describe("BootstrapAdminService", () => {
  const dto = {
    name: " Ada ",
    email: "ADA@example.com ",
    password: "secure-password",
  };
  let state: AdminBootstrap;
  let userExists: jest.Mock;
  let userSave: jest.Mock;
  let stateSave: jest.Mock;
  let service: BootstrapAdminService;

  beforeEach(() => {
    state = { id: 1, usedAt: null };
    userExists = jest.fn().mockResolvedValue(false);
    userSave = jest
      .fn()
      .mockImplementation(async (user) => ({ id: 42, ...user }));
    stateSave = jest.fn().mockResolvedValue(undefined);
    const manager = {
      getRepository: (entity: unknown) => {
        if (entity === AdminBootstrap) {
          return {
            findOne: jest.fn().mockImplementation(async () => state),
            save: stateSave,
          };
        }
        if (entity === User) {
          return {
            exist: userExists,
            create: (user: object) => user,
            save: userSave,
          };
        }
        if (entity === Role) {
          return {
            findOneBy: jest
              .fn()
              .mockResolvedValue({ id: 1, name: UserRole.ADMIN }),
          };
        }
        throw new Error("Repositorio inesperado");
      },
    };
    service = new BootstrapAdminService({
      transaction: async (
        callback: (value: typeof manager) => Promise<unknown>,
      ) => callback(manager),
    } as unknown as DataSource);
  });

  it("creates an admin with a bcrypt password and consumes the code", async () => {
    const result = await service.create(dto);
    expect(result).toEqual({
      id: 42,
      name: "Ada",
      email: "ada@example.com",
      role: UserRole.ADMIN,
    });
    expect(
      await bcrypt.compare(
        dto.password,
        userSave.mock.calls[0][0].passwordHash,
      ),
    ).toBe(true);
    expect(stateSave).toHaveBeenCalledWith(
      expect.objectContaining({ usedAt: expect.any(Date) }),
    );
    await expect(service.create(dto)).rejects.toBeInstanceOf(ConflictException);
    expect(userSave).toHaveBeenCalledTimes(1);
  });

  it("rejects an existing admin without consuming the code", async () => {
    userExists.mockResolvedValueOnce(true);
    await expect(service.create(dto)).rejects.toThrow(
      "Ya existe un administrador.",
    );
    expect(stateSave).not.toHaveBeenCalled();
    expect(userSave).not.toHaveBeenCalled();
  });

  it("does not consume the code if the email already exists", async () => {
    userExists.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    await expect(service.create(dto)).rejects.toThrow(
      "El correo electrónico ya está registrado.",
    );
    expect(stateSave).not.toHaveBeenCalled();
  });

  it("rejects passwords over bcrypt’s byte limit before consuming the code", async () => {
    await expect(
      service.create({ ...dto, password: "á".repeat(37) }),
    ).rejects.toThrow("72 bytes");
    expect(stateSave).not.toHaveBeenCalled();
  });
});
