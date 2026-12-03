import { Injectable } from "@nestjs/common";
import { Server } from "socket.io";
import {
  PUBLICATION_EVENT_TYPES,
  PublicationUpdatedEvent,
} from "./interfaces/publication-updated.interface";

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

    this.server
      .to(`publication:${publicationId}`)
      .emit("publication:updated", event);
  }

  emitCommentDeleted(
    publicationId: number,
    authorId: number,
    commentId: number,
  ): void {
    if (!this.server) {
      return;
    }

    const event: PublicationUpdatedEvent<{ id: number }> = {
      eventType: PUBLICATION_EVENT_TYPES.COMMENT_DELETED,
      publicationId,
      payload: { id: commentId },
    };

    this.server
      .to(`publication:${publicationId}`)
      .to(`user:${authorId}`)
      .emit("publication:updated", event);
  }
}
