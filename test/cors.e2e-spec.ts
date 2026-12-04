import { Controller, Get, INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { createCorsOptions, createCorsOptionsDelegate } from '../src/cors.config';

@Controller('publications')
class PublicationsTestController {
  @Get()
  findAll() {
    return [];
  }
}

describe('CORS (HTTP)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [PublicationsTestController],
    }).compile();
    app = moduleRef.createNestApplication();
    app.enableCors(
      createCorsOptionsDelegate(' https://frontend.example.com, http://localhost:3000 '),
    );
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('permite un origen configurado y la cabecera Authorization', async () => {
    const response = await request(app.getHttpServer())
      .get('/publications')
      .set('Origin', 'https://frontend.example.com')
      .set('Authorization', 'Bearer test')
      .expect(200);
    expect(response.headers['access-control-allow-origin']).toBe(
      'https://frontend.example.com',
    );
    expect(response.headers.vary).toContain('Origin');
  });

  it('no autoriza orígenes no incluidos o parecidos', async () => {
    for (const origin of [
      'https://no-autorizado.example.com',
      'https://frontend.example.com.evil.example',
      'http://localhost:3001',
    ]) {
      const response = await request(app.getHttpServer())
        .get('/publications')
        .set('Origin', origin)
        .expect(200);
      expect(response.headers['access-control-allow-origin']).toBeUndefined();
    }
  });

  it('no restringe las solicitudes sin cabecera Origin', async () => {
    const response = await request(app.getHttpServer())
      .get('/publications')
      .expect(200);
    expect(response.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('responde al preflight con los métodos y cabeceras exactos', async () => {
    const response = await request(app.getHttpServer())
      .options('/publications')
      .set('Origin', 'http://localhost:3000')
      .set('Access-Control-Request-Method', 'POST')
      .set('Access-Control-Request-Headers', 'authorization,content-type')
      .expect(204);
    expect(response.headers['access-control-allow-origin']).toBe(
      'http://localhost:3000',
    );
    expect(response.headers['access-control-allow-methods']).toBe(
      'GET,POST,PATCH,DELETE',
    );
    expect(response.headers['access-control-allow-headers']).toBe(
      'Authorization,Content-Type',
    );
  });

  it('permite la cabecera de inicialización solo en su ruta', async () => {
    for (const path of ['/auth/bootstrap-admin', '/auth/bootstrap-admin/', '/AUTH/bootstrap-admin']) {
      const response = await request(app.getHttpServer())
        .options(path)
        .set('Origin', 'http://localhost:3000')
        .set('Access-Control-Request-Method', 'POST')
        .set('Access-Control-Request-Headers', 'content-type,x-bootstrap-secret')
        .expect(204);
      expect(response.headers['access-control-allow-headers']).toBe(
        'Authorization,Content-Type,x-bootstrap-secret',
      );
    }
    const response = await request(app.getHttpServer())
      .options('/publications')
      .set('Origin', 'http://localhost:3000')
      .set('Access-Control-Request-Method', 'POST')
      .set('Access-Control-Request-Headers', 'x-bootstrap-secret')
      .expect(204);
    expect(response.headers['access-control-allow-headers']).toBe(
      'Authorization,Content-Type',
    );
  });

  it('no autoriza el preflight de un origen no permitido', async () => {
    const response = await request(app.getHttpServer())
      .options('/publications')
      .set('Origin', 'https://no-autorizado.example.com')
      .set('Access-Control-Request-Method', 'POST');
    expect(response.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('no anuncia métodos ni cabeceras fuera de la lista permitida', async () => {
    const response = await request(app.getHttpServer())
      .options('/publications')
      .set('Origin', 'http://localhost:3000')
      .set('Access-Control-Request-Method', 'PUT')
      .set('Access-Control-Request-Headers', 'x-custom')
      .expect(204);
    expect(response.headers['access-control-allow-methods']).toBe(
      'GET,POST,PATCH,DELETE',
    );
    expect(response.headers['access-control-allow-headers']).toBe(
      'Authorization,Content-Type',
    );
  });

  it('requiere al menos un origen configurado', () => {
    expect(() => createCorsOptions(undefined)).toThrow('CORS_ORIGINS');
    expect(() => createCorsOptions(' , ')).toThrow('CORS_ORIGINS');
  });
});
