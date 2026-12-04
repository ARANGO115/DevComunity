import { CorsOptions, CorsOptionsDelegate } from '@nestjs/common/interfaces/external/cors-options.interface';
import { Request } from 'express';

export function createCorsOptions(origins: string | undefined): CorsOptions {
  const allowedOrigins = origins
    ?.split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  if (!allowedOrigins?.length) {
    throw new Error('CORS_ORIGINS debe contener al menos un origen permitido.');
  }

  return {
    origin: allowedOrigins,
    methods: ['GET', 'POST', 'PATCH', 'DELETE'],
    allowedHeaders: ['Authorization', 'Content-Type'],
  };
}

export function createCorsOptionsDelegate(
  origins: string | undefined,
): CorsOptionsDelegate<Request> {
  const options = createCorsOptions(origins);
  const bootstrapOptions: CorsOptions = {
    ...options,
    allowedHeaders: ['Authorization', 'Content-Type', 'x-bootstrap-secret'],
  };
  return (request, callback) => {
    const isBootstrap = /^\/auth\/bootstrap-admin\/?$/i.test(request.path);
    callback(null, isBootstrap ? bootstrapOptions : options);
  };
}
