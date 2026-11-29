import {
  DynamicModule,
  INestApplication,
  Provider,
  UnauthorizedException,
} from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { ThrottlerModule } from '@nestjs/throttler';
import request from 'supertest';
import { AuthController } from '../src/auth/auth.controller';
import { AuthService } from '../src/auth/auth.service';
import { JwtAuthGuard } from '../src/auth/guards/jwt-auth.guard';
import { ComentariosController } from '../src/comentarios/comentarios.controller';
import { ComentariosService } from '../src/comentarios/comentarios.service';
import { PublicacionesController } from '../src/publicaciones/publicaciones.controller';
import { PublicacionesService } from '../src/publicaciones/publicaciones.service';

describe('Límites de peticiones (HTTP)', () => {
  let app: INestApplication;
  let login: jest.Mock;
  let createPublication: jest.Mock;
  let createComment: jest.Mock;
  let throttlerModule: DynamicModule;
  let globalGuard: Provider;

  beforeAll(async () => {
    const originalEnv = { ...process.env };
    Object.assign(process.env, {
      DB_HOST: 'localhost',
      DB_USERNAME: 'test',
      DB_PASSWORD: '',
      DB_NAME: 'test',
      JWT_SECRET: 'test-only-secret-with-at-least-32-characters',
      MAIL_HOST: 'localhost',
      MAIL_USER: 'test',
      MAIL_PASS: 'test',
      MAIL_FROM: 'test@example.com',
    });
    try {
      const { AppModule } = await import('../src/app.module');
      const imports = Reflect.getMetadata('imports', AppModule) as DynamicModule[];
      const providers = Reflect.getMetadata('providers', AppModule) as Provider[];
      const configuredModule = imports.find(
        (item) => item && item.module === ThrottlerModule,
      );
      const configuredGuard = providers.find(
        (item) => typeof item === 'object' && item !== null && 'provide' in item && item.provide === APP_GUARD,
      );
      if (!configuredModule || !configuredGuard) {
        throw new Error('Falta la configuración global de Throttler.');
      }
      throttlerModule = configuredModule;
      globalGuard = configuredGuard;
    } finally {
      process.env = originalEnv;
    }
  });

  beforeEach(async () => {
    login = jest.fn().mockRejectedValue(new UnauthorizedException('Credenciales inválidas.'));
    createPublication = jest.fn().mockResolvedValue({});
    createComment = jest.fn().mockResolvedValue({});
    const moduleRef = await Test.createTestingModule({
      imports: [throttlerModule],
      controllers: [AuthController, PublicacionesController, ComentariosController],
      providers: [
        globalGuard,
        { provide: AuthService, useValue: { login } },
        { provide: PublicacionesService, useValue: { create: createPublication, findAll: jest.fn().mockResolvedValue([]) } },
        { provide: ComentariosService, useValue: { create: createComment } },
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({ canActivate: () => true })
      .compile();
    app = moduleRef.createNestApplication();
    await app.init();
  });

  afterEach(async () => {
    await app.close();
    jest.restoreAllMocks();
  });

  it('permite cinco intentos de login y bloquea el sexto con las cabeceras requeridas', async () => {
    for (let i = 0; i < 5; i++) {
      await request(app.getHttpServer()).post('/auth/login').send({}).expect(401);
    }
    const response = await request(app.getHttpServer()).post('/auth/login').send({}).expect(429);
    expect(login).toHaveBeenCalledTimes(5);
    expect(response.body.statusCode).toBe(429);
    expect(response.body.message).toMatch(/Demasiadas peticiones/);
    expect(response.headers['x-ratelimit-remaining']).toBe('0');
    expect(Number(response.headers['retry-after'])).toBeGreaterThan(0);
  });

  it('permite volver a intentar cuando expira la ventana de 60 segundos', async () => {
    const now = Date.now();
    const clock = jest.spyOn(Date, 'now').mockReturnValue(now);
    for (let i = 0; i < 6; i++) {
      await request(app.getHttpServer()).post('/auth/login').send({});
    }
    clock.mockReturnValue(now + 59_999);
    await request(app.getHttpServer()).post('/auth/login').send({}).expect(429);
    clock.mockReturnValue(now + 60_001);
    await request(app.getHttpServer()).post('/auth/login').send({}).expect(401);
    expect(login).toHaveBeenCalledTimes(6);
  });

  it('mantiene contadores separados por IP detrás de un proxy confiable', async () => {
    app.getHttpAdapter().getInstance().set('trust proxy', true);
    for (let i = 0; i < 5; i++) {
      await request(app.getHttpServer())
        .post('/auth/login')
        .set('X-Forwarded-For', '192.0.2.1')
        .send({})
        .expect(401);
    }
    await request(app.getHttpServer())
      .post('/auth/login')
      .set('X-Forwarded-For', '192.0.2.1')
      .send({})
      .expect(429);
    await request(app.getHttpServer())
      .post('/auth/login')
      .set('X-Forwarded-For', '192.0.2.2')
      .send({})
      .expect(401);
  });

  it('no confía en cabeceras de IP sin configurar un proxy', async () => {
    for (let i = 0; i < 5; i++) {
      await request(app.getHttpServer())
        .post('/auth/login')
        .set('X-Forwarded-For', `192.0.2.${i + 1}`)
        .send({})
        .expect(401);
    }
    await request(app.getHttpServer())
      .post('/auth/login')
      .set('X-Forwarded-For', '192.0.2.6')
      .send({})
      .expect(429);
  });

  it('limita por separado la creación de publicaciones y comentarios', async () => {
    for (let i = 0; i < 15; i++) {
      await request(app.getHttpServer()).post('/publications').send({}).expect(201);
      await request(app.getHttpServer()).post(`/publications/${i + 1}/comments`).send({}).expect(201);
    }
    await request(app.getHttpServer()).post('/publications').send({}).expect(429);
    await request(app.getHttpServer()).post('/publications/1/comments').send({}).expect(429);
    expect(createPublication).toHaveBeenCalledTimes(15);
    expect(createComment).toHaveBeenCalledTimes(15);
  });

  it('aplica el límite predeterminado de 60 por ruta', async () => {
    for (let i = 0; i < 60; i++) {
      await request(app.getHttpServer()).get('/publications').expect(200);
    }
    await request(app.getHttpServer()).get('/publications').expect(429);
  });
});
