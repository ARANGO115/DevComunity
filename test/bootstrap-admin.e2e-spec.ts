import { Controller, Get, INestApplication, ValidationPipe } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { ApiBearerAuth, DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import { Test } from "@nestjs/testing";
import request from "supertest";
import { BootstrapAdminController } from "../src/auth/bootstrap-admin.controller";
import { BootstrapAdminService } from "../src/auth/bootstrap-admin.service";
import { BootstrapAdminGuard } from "../src/auth/guards/bootstrap-admin.guard";

@Controller("jwt-test")
class JwtTestController {
  @Get()
  @ApiBearerAuth()
  get() {
    return { ok: true };
  }
}

describe("Bootstrap admin HTTP", () => {
  const code = "a".repeat(64);
  const create = jest.fn().mockResolvedValue({
    id: 1,
    name: "Ada",
    email: "ada@example.com",
    role: "ADMIN",
  });
  let app: INestApplication;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [BootstrapAdminController, JwtTestController],
      providers: [
        BootstrapAdminGuard,
        { provide: ConfigService, useValue: { get: () => code } },
        { provide: BootstrapAdminService, useValue: { create } },
      ],
    }).compile();
    app = moduleRef.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it("rejects missing codes and invalid or privileged input", async () => {
    await request(app.getHttpServer())
      .post("/auth/bootstrap-admin")
      .send({
        name: "Ada",
        email: "ada@example.com",
        password: "secure-password",
      })
      .expect(401);
    await request(app.getHttpServer())
      .post("/auth/bootstrap-admin")
      .send({
        name: "Ada",
        email: "ada@example.com",
        password: "secure-password",
        bootstrapCode: code,
      })
      .expect(401);
    await request(app.getHttpServer())
      .post("/auth/bootstrap-admin")
      .set("Authorization", `Bearer ${code}`)
      .send({
        name: "Ada",
        email: "ada@example.com",
        password: "secure-password",
      })
      .expect(401);
    await request(app.getHttpServer())
      .post("/auth/bootstrap-admin")
      .set("x-bootstrap-secret", "b".repeat(64))
      .send({
        name: "Ada",
        email: "ada@example.com",
        password: "secure-password",
      })
      .expect(401);
    await request(app.getHttpServer())
      .post("/auth/bootstrap-admin")
      .set("x-bootstrap-secret", code)
      .send({
        name: "Ada",
        email: "ada@example.com",
        password: "secure-password",
        role: "ADMIN",
      })
      .expect(400);
    expect(create).not.toHaveBeenCalled();
  });

  it("accepts the header code and documents its dedicated Swagger parameter", async () => {
    await request(app.getHttpServer())
      .post("/auth/bootstrap-admin")
      .set("x-bootstrap-secret", code)
      .send({
        name: "Ada",
        email: "ada@example.com",
        password: "secure-password",
      })
      .expect(201)
      .expect({ id: 1, name: "Ada", email: "ada@example.com", role: "ADMIN" });
    const document = SwaggerModule.createDocument(
      app,
      new DocumentBuilder().addBearerAuth().build(),
    );
    expect(document.paths["/auth/bootstrap-admin"].post?.security).toBeUndefined();
    expect(document.paths["/auth/bootstrap-admin"].post?.parameters).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          name: "x-bootstrap-secret",
          in: "header",
          required: true,
          schema: { type: "string", format: "password" },
        }),
      ]),
    );
    expect(document.paths["/jwt-test"].get?.security).toEqual([{ bearer: [] }]);
  });
});
