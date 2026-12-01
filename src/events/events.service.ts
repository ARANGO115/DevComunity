import { Injectable } from '@nestjs/common';
import { Server } from 'socket.io';
import { PublicationUpdatedEvent } from './interfaces/publication-updated.interface';

@Injectable()
export class EventsService {
  private server?: Server;

  setServer(server: Server): void {
    this.server = server;
  }

  emitPublicationUpdated(
    publicationId: number,
    eventType: string,
    payload: unknown,
  ): void {
    if (!this.server) {
      return;
    }

    const event: PublicationUpdatedEvent = {
      eventType,
      publicationId,
      payload,
    };

    this.server.to(`publication:${publicationId}`).emit(
      'publication:updated',
      event,
    );
  }
}
