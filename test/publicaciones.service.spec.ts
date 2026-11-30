import {
  BadRequestException,
  ForbiddenException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Repository } from 'typeorm';
import { UserRole } from '../src/common/enums/user-role.enum';
import { AuthenticatedUser } from '../src/common/interfaces/authenticated-user.interface';
import { EventsGateway } from '../src/events/events.gateway';
import { MailService } from '../src/mail/mail.service';
import { Publicacion } from '../src/publicaciones/entities/publicacion.entity';
import { PublicacionesService } from '../src/publicaciones/publicaciones.service';

describe('PublicacionesService', () => {
  let service: PublicacionesService;
  let repository: {
    create: jest.Mock;
    find: jest.Mock;
    findOne: jest.Mock;
    createQueryBuilder: jest.Mock;
    save: jest.Mock;
    remove: jest.Mock;
  };
  let queryBuilder!: {
    select: jest.Mock;
    addSelect: jest.Mock;
    leftJoin: jest.Mock;
    where: jest.Mock;
    orderBy: jest.Mock;
    addOrderBy: jest.Mock;
    getMany: jest.Mock;
    getOne: jest.Mock;
  };
  let mailService: { sendModerationNotice: jest.Mock };
  let eventsGateway: { emitModerationAlert: jest.Mock };

  const author: AuthenticatedUser = {
    id: 1,
    name: 'Ada Lovelace',
    email: 'ada@example.com',
    role: UserRole.USUARIO,
  };
  const otherUser: AuthenticatedUser = { ...author, id: 2 };
  const admin: AuthenticatedUser = { ...otherUser, role: UserRole.ADMIN };
  const moderator: AuthenticatedUser = {
    ...otherUser,
    role: UserRole.MODERADOR,
  };
  const publication = {
    id: 7,
    title: 'Título',
    content: 'Contenido',
    author: { id: author.id, email: author.email },
  } as Publicacion;

  beforeEach(() => {
    queryBuilder = {
      select: jest.fn().mockReturnThis(),
      addSelect: jest.fn().mockReturnThis(),
      leftJoin: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      orderBy: jest.fn().mockReturnThis(),
      addOrderBy: jest.fn().mockReturnThis(),
      getMany: jest.fn().mockResolvedValue([publication]),
      getOne: jest.fn().mockResolvedValue(publication),
    };
    repository = {
      create: jest.fn((input) => input),
      find: jest.fn().mockResolvedValue([publication]),
      findOne: jest.fn().mockResolvedValue(publication),
      createQueryBuilder: jest.fn().mockReturnValue(queryBuilder),
      save: jest.fn(async (input) => ({ ...input, id: publication.id })),
      remove: jest.fn().mockResolvedValue(publication),
    };
    mailService = {
      sendModerationNotice: jest.fn().mockResolvedValue(undefined),
    };
    eventsGateway = {
      emitModerationAlert: jest.fn(),
    };
    service = new PublicacionesService(
      repository as unknown as Repository<Publicacion>,
      mailService as unknown as MailService,
      eventsGateway as unknown as EventsGateway,
    );
  });

  it('creates a publication using the authenticated user as author', async () => {
    await expect(
      service.create({ title: 'Título', content: 'Contenido' }, author),
    ).resolves.toBe(publication);

    expect(repository.create).toHaveBeenCalledWith({
      title: 'Título',
      content: 'Contenido',
      author: { id: author.id },
    });
    expect(repository.save).toHaveBeenCalled();
    expect(repository.createQueryBuilder).toHaveBeenCalledWith('publication');
    expect(queryBuilder.where).toHaveBeenCalledWith('publication.id = :id', {
      id: publication.id,
    });
    expect(queryBuilder.getOne).toHaveBeenCalled();
  });

  it('lists publications and returns one publication by id', async () => {
    await expect(service.findAll()).resolves.toEqual([publication]);
    await expect(service.findOne(publication.id)).resolves.toBe(publication);
    expect(repository.createQueryBuilder).toHaveBeenNthCalledWith(
      1,
      'publication',
    );
    expect(queryBuilder.leftJoin).toHaveBeenCalledWith(
      'publication.author',
      'author',
    );
    expect(queryBuilder.addSelect).toHaveBeenCalledWith([
      'author.id',
      'author.name',
    ]);
    expect(queryBuilder.getMany).toHaveBeenCalled();
    expect(queryBuilder.where).toHaveBeenCalledWith('publication.id = :id', {
      id: publication.id,
    });
    expect(queryBuilder.getOne).toHaveBeenCalled();
  });

  it('returns 404 when a publication does not exist', async () => {
    queryBuilder.getOne.mockResolvedValue(null);

    await expect(service.findOne(404)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('allows the author to edit and permits ADMIN to edit another user publication', async () => {
    await service.update(publication.id, { title: 'Editada' }, author);
    await service.update(publication.id, { content: 'Moderada' }, admin);

    expect(repository.save).toHaveBeenCalledTimes(2);
  });

  it('rejects edits by another user and rejects an empty partial update', async () => {
    await expect(
      service.update(publication.id, { title: 'No permitido' }, otherUser),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(
      service.update(publication.id, { title: 'No permitido' }, moderator),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(
      service.update(publication.id, {}, author),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it.each([author, moderator, admin])(
    'allows authorized user %s to delete',
    async (user) => {
      await service.remove(publication.id, user);

      expect(repository.remove).toHaveBeenCalledWith(publication);
    },
  );

  it.each([moderator, admin])(
    'sends a moderation receipt when %s deletes someone else’s publication',
    async (user) => {
      await service.remove(publication.id, user);

      expect(mailService.sendModerationNotice).toHaveBeenCalledWith(
        author.email,
        expect.objectContaining({
          contentType: 'publicación',
          reference: publication.title,
          executorRole: user.role,
          deletedAt: expect.any(Date),
          cascadeDeletion: true,
        }),
      );
      expect(repository.remove.mock.invocationCallOrder[0]).toBeLessThan(
        mailService.sendModerationNotice.mock.invocationCallOrder[0],
      );
    },
  );

  it('does not send a moderation receipt when the publication author deletes it', async () => {
    await service.remove(publication.id, author);

    expect(repository.remove).toHaveBeenCalledWith(publication);
    expect(mailService.sendModerationNotice).not.toHaveBeenCalled();
  });

  it('keeps publication deletion successful when SMTP fails', async () => {
    const smtpError = new Error('SMTP unavailable');
    mailService.sendModerationNotice.mockRejectedValueOnce(smtpError);
    const loggerError = jest
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);

    try {
      await expect(
        service.remove(publication.id, moderator),
      ).resolves.toBeUndefined();
      expect(repository.remove).toHaveBeenCalledWith(publication);
      expect(loggerError).toHaveBeenCalledWith(
        expect.stringContaining('publicación 7'),
        smtpError.stack,
      );
    } finally {
      loggerError.mockRestore();
    }
  });

  it('rejects deletion by another regular user', async () => {
    await expect(
      service.remove(publication.id, otherUser),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(repository.remove).not.toHaveBeenCalled();
  });
});
