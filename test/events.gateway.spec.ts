import { JwtService } from "@nestjs/jwt";
import { Socket } from "socket.io";
import { Repository } from "typeorm";
import { UserRole } from "../src/common/enums/user-role.enum";
import { EventsGateway } from "../src/events/events.gateway";
import { EventsService } from "../src/events/events.service";
import { Publicacion } from "../src/publicaciones/entities/publicacion.entity";

describe("EventsGateway publication rooms", () => {
  const invalidPublicationError = {
    status: "error",
    message: "Publicación inválida o no encontrada",
  };
  let gateway: EventsGateway;
  let jwtService: { verifyAsync: jest.Mock };
  let publicacionesRepository: { findOneBy: jest.Mock };
  let eventsService: { setServer: jest.Mock };
  let client: {
    data: { user?: { id: number; role: UserRole } };
    handshake: { auth: { token?: string }; headers: Record<string, string> };
    join: jest.Mock;
    leave: jest.Mock;
    emit: jest.Mock;
    disconnect: jest.Mock;
  };

  beforeEach(() => {
    jwtService = {
      verifyAsync: jest
        .fn()
        .mockResolvedValue({ sub: 1, role: UserRole.USUARIO }),
    };
    publicacionesRepository = {
      findOneBy: jest.fn().mockResolvedValue({ id: 5 }),
    };
    eventsService = {
      setServer: jest.fn(),
    };
    gateway = new EventsGateway(
      jwtService as unknown as JwtService,
      publicacionesRepository as unknown as Repository<Publicacion>,
      eventsService as unknown as EventsService,
    );
    client = {
      data: { user: { id: 1, role: UserRole.USUARIO } },
      handshake: { auth: { token: "valid-token" }, headers: {} },
      join: jest.fn().mockResolvedValue(undefined),
      leave: jest.fn().mockResolvedValue(undefined),
      emit: jest.fn(),
      disconnect: jest.fn(),
    };
  });

  it("initializes the shared Socket.IO server reference", () => {
    const server = { to: jest.fn() };

    gateway.afterInit(server as never);

    expect(eventsService.setServer).toHaveBeenCalledWith(server);
  });

  it("joins the authenticated user to their personal room", async () => {
    jwtService.verifyAsync.mockResolvedValueOnce({
      sub: 5,
      role: UserRole.USUARIO,
    });

    await gateway.handleConnection(client as unknown as Socket);

    expect(jwtService.verifyAsync).toHaveBeenCalledWith("valid-token");
    expect(client.data.user).toEqual({ id: 5, role: UserRole.USUARIO });
    expect(client.join).toHaveBeenCalledWith("user:5");
    expect(client.emit).toHaveBeenCalledWith("socket:ready", { userId: 5 });
  });

  it.each([UserRole.MODERADOR, UserRole.ADMIN])(
    "allows %s to join the moderators room",
    async (role) => {
      client.data.user = { id: 5, role };

      await expect(
        gateway.handleJoinModerators(client as unknown as Socket),
      ).resolves.toEqual({ status: "ok", room: "role:moderators" });

      expect(client.join).toHaveBeenCalledWith("role:moderators");
      expect(client.emit).not.toHaveBeenCalled();
    },
  );

  it("denies regular users access to the moderators room", async () => {
    await gateway.handleJoinModerators(client as unknown as Socket);

    expect(client.emit).toHaveBeenCalledWith("exception", {
      status: "error",
      message: "Forbidden",
    });
    expect(client.join).not.toHaveBeenCalled();
  });

  it("emits moderation alerts to the author and moderators rooms", () => {
    const emit = jest.fn();
    const roomEmitter = { to: jest.fn(), emit };
    roomEmitter.to.mockReturnValue(roomEmitter);
    const server = { to: jest.fn().mockReturnValue(roomEmitter) };
    gateway.server = server as never;
    const payload = {
      entityType: "comment" as const,
      entityId: 12,
      action: "DELETED" as const,
      moderatedByRole: "MODERADOR" as const,
      timestamp: "2026-12-03T14:00:00.000Z",
    };

    gateway.emitModerationAlert(5, payload);

    expect(server.to).toHaveBeenCalledWith("user:5");
    expect(roomEmitter.to).toHaveBeenCalledWith("role:moderators");
    expect(emit).toHaveBeenCalledWith("moderation:alert", payload);
  });

  it("joins the publication room when the publication exists", async () => {
    await expect(
      gateway.handleJoinPublication(client as unknown as Socket, {
        publicationId: 5,
      }),
    ).resolves.toEqual({ status: "ok", room: "publication:5" });

    expect(publicacionesRepository.findOneBy).toHaveBeenCalledWith({ id: 5 });
    expect(client.join).toHaveBeenCalledWith("publication:5");
    expect(client.emit).not.toHaveBeenCalled();
  });

  it("leaves the publication room when the publication exists", async () => {
    await expect(
      gateway.handleLeavePublication(client as unknown as Socket, {
        publicationId: 5,
      }),
    ).resolves.toEqual({ status: "ok", room: "publication:5" });

    expect(client.leave).toHaveBeenCalledWith("publication:5");
  });

  it.each([0, -1, 1.5, "abc", null, undefined, {}])(
    "rejects an invalid publication id %p without joining a room",
    async (publicationId) => {
      await expect(
        gateway.handleJoinPublication(client as unknown as Socket, {
          publicationId,
        }),
      ).resolves.toEqual(invalidPublicationError);

      expect(client.emit).toHaveBeenCalledWith(
        "exception",
        invalidPublicationError,
      );
      expect(client.join).not.toHaveBeenCalled();
    },
  );

  it("rejects a missing publication without joining a room", async () => {
    publicacionesRepository.findOneBy.mockResolvedValueOnce(null);

    await expect(
      gateway.handleJoinPublication(client as unknown as Socket, {
        publicationId: 404,
      }),
    ).resolves.toEqual(invalidPublicationError);

    expect(client.emit).toHaveBeenCalledWith(
      "exception",
      invalidPublicationError,
    );
    expect(client.join).not.toHaveBeenCalled();
  });

  it("rejects unauthenticated clients without joining a room", async () => {
    client.data.user = undefined;

    await expect(
      gateway.handleJoinPublication(client as unknown as Socket, {
        publicationId: 5,
      }),
    ).resolves.toEqual({ status: "error", message: "Unauthorized" });

    expect(client.join).not.toHaveBeenCalled();
  });
});

describe("EventsService publication updates", () => {
  it("emits publication:updated only to the publication room", () => {
    const emit = jest.fn();
    const to = jest.fn().mockReturnValue({ emit });
    const service = new EventsService();
    service.setServer({ to } as never);

    service.emitPublicationUpdated(5, "COMMENT_CREATED", { id: 10 });

    expect(to).toHaveBeenCalledWith("publication:5");
    expect(to).toHaveBeenCalledTimes(1);
    expect(emit).toHaveBeenCalledWith("publication:updated", {
      eventType: "COMMENT_CREATED",
      publicationId: 5,
      payload: { id: 10 },
    });
  });

  it("emits comment deletions to the publication and author rooms", () => {
    const emit = jest.fn();
    const roomEmitter = { to: jest.fn(), emit };
    roomEmitter.to.mockReturnValue(roomEmitter);
    const server = { to: jest.fn().mockReturnValue(roomEmitter) };
    const service = new EventsService();
    service.setServer(server as never);

    service.emitCommentDeleted(5, 3, 10);

    expect(server.to).toHaveBeenCalledWith("publication:5");
    expect(roomEmitter.to).toHaveBeenCalledWith("user:3");
    expect(emit).toHaveBeenCalledWith("publication:updated", {
      eventType: "COMMENT_DELETED",
      publicationId: 5,
      payload: { id: 10 },
    });
  });
});
