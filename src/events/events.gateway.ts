import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayInit,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from "@nestjs/websockets";
import { JwtService } from "@nestjs/jwt";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import { Server, Socket } from "socket.io";
import { UserRole } from "../common/enums/user-role.enum";
import { Publicacion } from "../publicaciones/entities/publicacion.entity";
import { EventsService } from "./events.service";
import { ModerationAlertPayload } from "./interfaces/moderation-alert.interface";

interface SocketUser {
  id: number;
  role: UserRole;
}

const INVALID_PUBLICATION_MESSAGE = "Publicación inválida o no encontrada";

@WebSocketGateway({ cors: { origin: "*" } })
export class EventsGateway implements OnGatewayConnection, OnGatewayInit {
  @WebSocketServer()
  server: Server;

  constructor(
    private readonly jwtService: JwtService,
    @InjectRepository(Publicacion)
    private readonly publicacionesRepository: Repository<Publicacion>,
    private readonly eventsService: EventsService,
  ) {}

  afterInit(server: Server): void {
    this.eventsService.setServer(server);
  }

  async handleConnection(client: Socket): Promise<void> {
    try {
      const authToken = client.handshake.auth?.token as string | undefined;
      const headerAuth = client.handshake.headers?.authorization;
      const token =
        authToken ??
        (typeof headerAuth === "string" && headerAuth.startsWith("Bearer ")
          ? headerAuth.slice(7)
          : undefined);

      if (!token) {
        client.emit("exception", { status: "error", message: "Unauthorized" });
        client.disconnect();
        return;
      }

      const payload = await this.jwtService.verifyAsync<{
        sub?: number;
        id?: number;
        role: UserRole;
      }>(token);

      const userId = Number(payload.sub ?? payload.id);
      if (!Number.isFinite(userId)) {
        client.emit("exception", { status: "error", message: "Unauthorized" });
        client.disconnect();
        return;
      }

      client.data.user = {
        id: userId,
        role: payload.role,
      } satisfies SocketUser;

      await client.join(`user:${userId}`);
      client.emit("socket:ready", { userId });
    } catch {
      client.emit("exception", { status: "error", message: "Unauthorized" });
      client.disconnect();
    }
  }

  @SubscribeMessage("join:moderators")
  async handleJoinModerators(@ConnectedSocket() client: Socket) {
    const user = client.data.user as SocketUser | undefined;
    const isAllowed =
      user?.role === UserRole.MODERADOR || user?.role === UserRole.ADMIN;

    if (!isAllowed) {
      client.emit("exception", {
        status: "error",
        message: "Forbidden",
      });
      return;
    }

    await client.join("role:moderators");
    return { status: "ok", room: "role:moderators" };
  }

  @SubscribeMessage("joinPublication")
  async handleJoinPublication(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: unknown,
  ) {
    const validation = await this.validatePublicationAccess(client, data);
    if ("error" in validation) {
      return validation.error;
    }

    const room = `publication:${validation.publicationId}`;
    await client.join(room);
    return { status: "ok", room };
  }

  @SubscribeMessage("leavePublication")
  async handleLeavePublication(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: unknown,
  ) {
    const validation = await this.validatePublicationAccess(client, data);
    if ("error" in validation) {
      return validation.error;
    }

    const room = `publication:${validation.publicationId}`;
    await client.leave(room);
    return { status: "ok", room };
  }

  private async validatePublicationAccess(
    client: Socket,
    data: unknown,
  ): Promise<
    { publicationId: number } | { error: { status: "error"; message: string } }
  > {
    const user = client.data.user as SocketUser | undefined;
    if (!user) {
      return { error: this.emitError(client, "Unauthorized") };
    }

    const publicationId = this.extractPublicationId(data);
    if (publicationId === null) {
      return {
        error: this.emitError(client, INVALID_PUBLICATION_MESSAGE),
      };
    }

    const publicacion = await this.publicacionesRepository.findOneBy({
      id: publicationId,
    });
    if (!publicacion) {
      return {
        error: this.emitError(client, INVALID_PUBLICATION_MESSAGE),
      };
    }

    return { publicationId };
  }

  private extractPublicationId(data: unknown): number | null {
    const value =
      typeof data === "object" && data !== null && "publicationId" in data
        ? (data as { publicationId?: unknown }).publicationId
        : data;

    if (typeof value === "number") {
      return Number.isSafeInteger(value) && value > 0 ? value : null;
    }

    if (typeof value === "string" && /^[1-9]\d*$/.test(value.trim())) {
      const parsed = Number(value.trim());
      return Number.isSafeInteger(parsed) ? parsed : null;
    }

    return null;
  }

  private emitError(
    client: Socket,
    message: string,
  ): { status: "error"; message: string } {
    const error = { status: "error" as const, message };
    client.emit("exception", error);
    return error;
  }

  emitModerationAlert(authorId: number, payload: ModerationAlertPayload): void {
    this.server
      .to(`user:${authorId}`)
      .to("role:moderators")
      .emit("moderation:alert", payload);
  }
}
