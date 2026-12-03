import {
  BadRequestException,
  ForbiddenException,
  Logger,
  NotFoundException,
  ValidationPipe,
} from "@nestjs/common";
import { plainToInstance } from "class-transformer";
import { validate } from "class-validator";
import { Repository } from "typeorm";
import { UserRole } from "../src/common/enums/user-role.enum";
import { AuthenticatedUser } from "../src/common/interfaces/authenticated-user.interface";
import { Publicacion } from "../src/publicaciones/entities/publicacion.entity";
import { CreateComentarioDto } from "../src/comentarios/dto/create-comentario.dto";
import { UpdateComentarioDto } from "../src/comentarios/dto/update-comentario.dto";
import { Comentario } from "../src/comentarios/entities/comentario.entity";
import { ComentariosService } from "../src/comentarios/comentarios.service";
import { EventsService } from "../src/events/events.service";
import { EventsGateway } from "../src/events/events.gateway";
import { PUBLICATION_EVENT_TYPES } from "../src/events/interfaces/publication-updated.interface";
import { MailService } from "../src/mail/mail.service";

describe("ComentariosService", () => {
  let service: ComentariosService;
  let commentsRepository: {
    create: jest.Mock;
    save: jest.Mock;
    find: jest.Mock;
    findOne: jest.Mock;
    softRemove: jest.Mock;
  };
  let publicationsRepository: { findOneBy: jest.Mock; findOne: jest.Mock };
  let mailService: {
    sendNewCommentNotification: jest.Mock;
    sendModerationNotice: jest.Mock;
  };
  let eventsService: {
    emitPublicationUpdated: jest.Mock;
    emitCommentDeleted: jest.Mock;
  };
  let eventsGateway: { emitModerationAlert: jest.Mock };
  const publicationOwner = {
    id: 3,
    name: "Katherine Johnson",
    email: "katherine@example.com",
  };

  const author: AuthenticatedUser = {
    id: 1,
    name: "Ada Lovelace",
    email: "ada@example.com",
    role: UserRole.USUARIO,
  };
  const otherUser: AuthenticatedUser = {
    id: 2,
    name: "Grace Hopper",
    email: "grace@example.com",
    role: UserRole.USUARIO,
  };
  const comment = {
    id: 10,
    content: "Comentario inicial",
    publication: { id: 20, title: "Publicación de referencia" },
    author: {
      id: author.id,
      name: author.name,
      email: author.email,
      passwordHash: "must-not-be-returned",
    },
  } as Comentario;

  beforeEach(() => {
    commentsRepository = {
      create: jest.fn((value) => value),
      save: jest.fn().mockImplementation(async (value) => value),
      find: jest.fn().mockResolvedValue([comment]),
      findOne: jest.fn().mockResolvedValue(comment),
      softRemove: jest.fn().mockResolvedValue(comment),
    };
    publicationsRepository = {
      findOneBy: jest.fn().mockResolvedValue({ id: 20 }),
      findOne: jest.fn().mockResolvedValue({
        id: 20,
        title: "Publicación de prueba",
        author: publicationOwner,
      }),
    };
    mailService = {
      sendNewCommentNotification: jest.fn().mockResolvedValue(undefined),
      sendModerationNotice: jest.fn().mockResolvedValue(undefined),
    };
    eventsService = {
      emitPublicationUpdated: jest.fn(),
      emitCommentDeleted: jest.fn(),
    };
    eventsGateway = {
      emitModerationAlert: jest.fn(),
    };
    service = new ComentariosService(
      commentsRepository as unknown as Repository<Comentario>,
      publicationsRepository as unknown as Repository<Publicacion>,
      mailService as unknown as MailService,
      eventsService as unknown as EventsService,
      eventsGateway as unknown as EventsGateway,
    );
  });

  it("creates a comment using the authenticated author and existing publication", async () => {
    commentsRepository.save.mockResolvedValueOnce({ ...comment, id: 10 });
    const content = "Nuevo comentario";

    const result = await service.create(
      20,
      { content } as CreateComentarioDto,
      author,
    );

    expect(publicationsRepository.findOne).toHaveBeenCalledWith({
      where: { id: 20 },
      relations: { author: true },
    });
    expect(commentsRepository.create).toHaveBeenCalledWith({
      content,
      publication: { id: 20 },
      author: { id: author.id },
    });
    expect(commentsRepository.save).toHaveBeenCalled();
    expect(mailService.sendNewCommentNotification).toHaveBeenCalledWith(
      publicationOwner.email,
      "Publicación de prueba",
      author.name,
      content,
    );
    expect(commentsRepository.findOne).toHaveBeenCalledWith({
      where: { id: 10 },
      relations: { author: true, publication: true },
    });
    expect(result.author).toEqual({ id: author.id, name: author.name });
    expect(JSON.stringify(result)).not.toContain("passwordHash");
    expect(JSON.stringify(result)).not.toContain(author.email);
    expect(eventsService.emitPublicationUpdated).toHaveBeenCalledWith(
      20,
      PUBLICATION_EVENT_TYPES.COMMENT_CREATED,
      result,
    );
    expect(
      eventsService.emitPublicationUpdated.mock.invocationCallOrder[0],
    ).toBeLessThan(
      mailService.sendNewCommentNotification.mock.invocationCallOrder[0],
    );
  });

  it("does not send a notification when the publication author comments", async () => {
    await service.create(
      20,
      { content: "Mi propio comentario" } as CreateComentarioDto,
      { ...author, id: publicationOwner.id },
    );

    expect(commentsRepository.save).toHaveBeenCalled();
    expect(mailService.sendNewCommentNotification).not.toHaveBeenCalled();
  });

  it("returns the created comment without waiting for the notification email", async () => {
    let finishEmail!: () => void;
    mailService.sendNewCommentNotification.mockReturnValueOnce(
      new Promise<void>((resolve) => {
        finishEmail = resolve;
      }),
    );

    await expect(
      service.create(
        20,
        { content: "Comentario inmediato" } as CreateComentarioDto,
        author,
      ),
    ).resolves.toEqual(expect.objectContaining({ content: comment.content }));

    expect(mailService.sendNewCommentNotification).toHaveBeenCalled();
    finishEmail();
  });

  it("logs SMTP failures without failing comment creation", async () => {
    const smtpError = new Error("SMTP unavailable");
    mailService.sendNewCommentNotification.mockRejectedValueOnce(smtpError);
    let resolveLogged!: () => void;
    const logged = new Promise<void>((resolve) => {
      resolveLogged = resolve;
    });
    const loggerError = jest
      .spyOn(Logger.prototype, "error")
      .mockImplementation(() => resolveLogged());

    await expect(
      service.create(
        20,
        { content: "Comentario persistido" } as CreateComentarioDto,
        author,
      ),
    ).resolves.toEqual(expect.objectContaining({ content: comment.content }));
    await logged;

    expect(commentsRepository.save).toHaveBeenCalled();
    expect(loggerError).toHaveBeenCalledWith(
      "No se pudo enviar la notificación de comentario para la publicación 20.",
      smtpError.stack,
    );
    loggerError.mockRestore();
  });

  it("does not create a comment for a missing publication", async () => {
    publicationsRepository.findOne.mockResolvedValue(null);

    await expect(
      service.create(
        404,
        { content: "Comentario" } as CreateComentarioDto,
        author,
      ),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(commentsRepository.save).not.toHaveBeenCalled();
    expect(eventsService.emitPublicationUpdated).not.toHaveBeenCalled();
  });

  it("returns not found when listing comments for a missing publication", async () => {
    publicationsRepository.findOneBy.mockResolvedValue(null);

    await expect(service.findByPublication(404)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(commentsRepository.find).not.toHaveBeenCalled();
  });

  it("lists comments for an existing publication in chronological order", async () => {
    await expect(service.findByPublication(20)).resolves.toEqual([
      {
        id: comment.id,
        content: comment.content,
        publicationId: comment.publication.id,
        author: { id: author.id, name: author.name },
        createdAt: undefined,
      },
    ]);
    expect(commentsRepository.find).toHaveBeenCalledWith({
      where: { publication: { id: 20 } },
      relations: { author: true, publication: true },
      order: { createdAt: "ASC", id: "ASC" },
    });
  });

  it("rejects edits by a user who is not the comment author", async () => {
    await expect(
      service.update(
        10,
        { content: "Editado" } as UpdateComentarioDto,
        otherUser,
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(commentsRepository.save).not.toHaveBeenCalled();
  });

  it("updates a comment when requested by its author", async () => {
    const editableComment = {
      ...comment,
      author: { id: author.id, name: author.name },
    };
    commentsRepository.findOne.mockResolvedValue(editableComment);

    await service.update(
      10,
      { content: "Editado" } as UpdateComentarioDto,
      author,
    );

    expect(commentsRepository.save).toHaveBeenCalledWith(
      expect.objectContaining({ id: 10, content: "Editado" }),
    );
  });

  it("returns not found when editing a missing comment", async () => {
    commentsRepository.findOne.mockResolvedValue(null);

    await expect(
      service.update(
        404,
        { content: "Editado" } as UpdateComentarioDto,
        author,
      ),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it("allows a moderator to delete another user’s comment", async () => {
    const moderator = { ...otherUser, role: UserRole.MODERADOR };

    await expect(service.remove(10, moderator)).resolves.toBeUndefined();
    expect(commentsRepository.softRemove).toHaveBeenCalledWith(comment);
    expect(eventsService.emitCommentDeleted).toHaveBeenCalledWith(
      comment.publication.id,
      author.id,
      comment.id,
    );
    expect(mailService.sendModerationNotice).toHaveBeenCalledWith(
      author.email,
      expect.objectContaining({
        contentType: "comentario",
        reference: "Comentario #10 en «Publicación de referencia»",
        executorRole: UserRole.MODERADOR,
        deletedAt: expect.any(Date),
        cascadeDeletion: false,
      }),
    );
    expect(eventsGateway.emitModerationAlert).toHaveBeenCalledWith(
      author.id,
      expect.objectContaining({
        entityType: "comment",
        entityId: comment.id,
        action: "DELETED",
        moderatedByRole: UserRole.MODERADOR,
        timestamp: expect.any(String),
      }),
    );
    const alert = eventsGateway.emitModerationAlert.mock.calls[0][1];
    expect(new Date(alert.timestamp).toISOString()).toBe(alert.timestamp);
  });

  it("allows an admin to delete another user’s comment and sends a receipt", async () => {
    const admin = { ...otherUser, role: UserRole.ADMIN };

    await expect(service.remove(10, admin)).resolves.toBeUndefined();
    expect(commentsRepository.softRemove).toHaveBeenCalledWith(comment);
    expect(eventsService.emitCommentDeleted).toHaveBeenCalledWith(
      comment.publication.id,
      author.id,
      comment.id,
    );
    expect(mailService.sendModerationNotice).toHaveBeenCalledWith(
      author.email,
      expect.objectContaining({ executorRole: UserRole.ADMIN }),
    );
    expect(eventsGateway.emitModerationAlert).toHaveBeenCalledWith(
      author.id,
      expect.objectContaining({
        entityType: "comment",
        entityId: comment.id,
        action: "DELETED",
        moderatedByRole: UserRole.ADMIN,
        timestamp: expect.any(String),
      }),
    );
  });

  it("does not send a moderation receipt when the comment author deletes it", async () => {
    await expect(service.remove(10, author)).resolves.toBeUndefined();

    expect(commentsRepository.softRemove).toHaveBeenCalledWith(comment);
    expect(eventsService.emitCommentDeleted).toHaveBeenCalledWith(
      comment.publication.id,
      author.id,
      comment.id,
    );
    expect(mailService.sendModerationNotice).not.toHaveBeenCalled();
    expect(eventsGateway.emitModerationAlert).not.toHaveBeenCalled();
  });

  it("keeps comment deletion successful when SMTP fails", async () => {
    const moderator = { ...otherUser, role: UserRole.MODERADOR };
    const smtpError = new Error("SMTP unavailable");
    mailService.sendModerationNotice.mockRejectedValueOnce(smtpError);
    let resolveLogged!: () => void;
    const logged = new Promise<void>((resolve) => {
      resolveLogged = resolve;
    });
    const loggerError = jest
      .spyOn(Logger.prototype, "error")
      .mockImplementation(() => resolveLogged());

    try {
      await expect(service.remove(10, moderator)).resolves.toBeUndefined();
      await logged;
      expect(commentsRepository.softRemove).toHaveBeenCalledWith(comment);
      expect(loggerError).toHaveBeenCalledWith(
        expect.stringContaining("comentario 10"),
        smtpError.stack,
      );
    } finally {
      loggerError.mockRestore();
    }
  });

  it("rejects deletion by another regular user", async () => {
    await expect(service.remove(10, otherUser)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(commentsRepository.softRemove).not.toHaveBeenCalled();
    expect(eventsService.emitPublicationUpdated).not.toHaveBeenCalled();
    expect(eventsService.emitCommentDeleted).not.toHaveBeenCalled();
    expect(eventsGateway.emitModerationAlert).not.toHaveBeenCalled();
  });

  it("uses saved comment details even if repository removal mutates the entity", async () => {
    const moderator = { ...otherUser, role: UserRole.MODERADOR };
    let finishEmail!: () => void;
    const loadedComment = {
      ...comment,
      publication: { ...comment.publication },
      author: { ...comment.author },
    };
    mailService.sendModerationNotice.mockReturnValueOnce(
      new Promise<void>((resolve) => {
        finishEmail = resolve;
      }),
    );
    commentsRepository.findOne.mockResolvedValueOnce(loadedComment);
    commentsRepository.softRemove.mockImplementationOnce(async (entity) => {
      Object.assign(entity, { id: undefined, publication: undefined });
      return entity;
    });

    await service.remove(10, moderator);

    expect(eventsService.emitCommentDeleted).toHaveBeenCalledWith(
      20,
      author.id,
      10,
    );
    expect(mailService.sendModerationNotice).toHaveBeenCalledWith(
      author.email,
      expect.objectContaining({
        reference: "Comentario #10 en «Publicación de referencia»",
      }),
    );
    finishEmail();
  });
});

describe("Comentario DTO validation", () => {
  it("trims and accepts non-empty comment content", async () => {
    const dto = plainToInstance(CreateComentarioDto, {
      content: "  Comentario válido  ",
    });

    expect(dto.content).toBe("Comentario válido");
    await expect(validate(dto)).resolves.toHaveLength(0);
  });

  it("rejects blank content and content longer than 2000 characters", async () => {
    const blank = plainToInstance(UpdateComentarioDto, { content: "   " });
    const tooLong = plainToInstance(CreateComentarioDto, {
      content: "x".repeat(2001),
    });

    expect(await validate(blank)).not.toHaveLength(0);
    expect(await validate(tooLong)).not.toHaveLength(0);
  });

  it("rejects client-supplied author identifiers in request bodies", async () => {
    const pipe = new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    });

    await expect(
      pipe.transform(
        { content: "Comentario", authorId: 999 },
        { type: "body", metatype: CreateComentarioDto },
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
