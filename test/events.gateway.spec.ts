import { JwtService } from '@nestjs/jwt';
import { Socket } from 'socket.io';
import { Repository } from 'typeorm';
import { UserRole } from '../src/common/enums/user-role.enum';
import { EventsGateway } from '../src/events/events.gateway';
import { EventsService } from '../src/events/events.service';
import { Publicacion } from '../src/publicaciones/entities/publicacion.entity';

describe('EventsGateway publication rooms', () => {
  const invalidPublicationError = {
    status: 'error',
    message: 'Publicación inválida o no encontrada',
  };
  let gateway: EventsGateway;
  let publicacionesRepository: { findOneBy: jest.Mock };
  let eventsService: { setServer: jest.Mock };
  let client: {
    data: { user?: { id: number; role: UserRole } };
    join: jest.Mock;
    leave: jest.Mock;
    emit: jest.Mock;
  };

  beforeEach(() => {
    publicacionesRepository = {
      findOneBy: jest.fn().mockResolvedValue({ id: 5 }),
    };
    eventsService = {
      setServer: jest.fn(),
    };
    gateway = new EventsGateway(
      {} as JwtService,
      publicacionesRepository as unknown as Repository<Publicacion>,
      eventsService as unknown as EventsService,
    );
    client = {
      data: { user: { id: 1, role: UserRole.USUARIO } },
      join: jest.fn().mockResolvedValue(undefined),
      leave: jest.fn().mockResolvedValue(undefined),
      emit: jest.fn(),
    };
  });

  it('initializes the shared Socket.IO server reference', () => {
    const server = { to: jest.fn() };

    gateway.afterInit(server as never);

    expect(eventsService.setServer).toHaveBeenCalledWith(server);
  });

  it('joins the publication room when the publication exists', async () => {
    await expect(
      gateway.handleJoinPublication(
        client as unknown as Socket,
        { publicationId: 5 },
      ),
    ).resolves.toEqual({ status: 'ok', room: 'publication:5' });

    expect(publicacionesRepository.findOneBy).toHaveBeenCalledWith({ id: 5 });
    expect(client.join).toHaveBeenCalledWith('publication:5');
    expect(client.emit).not.toHaveBeenCalled();
  });

  it('leaves the publication room when the publication exists', async () => {
    await expect(
      gateway.handleLeavePublication(
        client as unknown as Socket,
        { publicationId: 5 },
      ),
    ).resolves.toEqual({ status: 'ok', room: 'publication:5' });

    expect(client.leave).toHaveBeenCalledWith('publication:5');
  });

  it.each([0, -1, 1.5, 'abc', null, undefined, {}])(
    'rejects an invalid publication id %p without joining a room',
    async (publicationId) => {
      await expect(
        gateway.handleJoinPublication(client as unknown as Socket, {
          publicationId,
        }),
      ).resolves.toEqual(invalidPublicationError);

      expect(client.emit).toHaveBeenCalledWith(
        'exception',
        invalidPublicationError,
      );
      expect(client.join).not.toHaveBeenCalled();
    },
  );

  it('rejects a missing publication without joining a room', async () => {
    publicacionesRepository.findOneBy.mockResolvedValueOnce(null);

    await expect(
      gateway.handleJoinPublication(
        client as unknown as Socket,
        { publicationId: 404 },
      ),
    ).resolves.toEqual(invalidPublicationError);

    expect(client.emit).toHaveBeenCalledWith(
      'exception',
      invalidPublicationError,
    );
    expect(client.join).not.toHaveBeenCalled();
  });

  it('rejects unauthenticated clients without joining a room', async () => {
    client.data.user = undefined;

    await expect(
      gateway.handleJoinPublication(
        client as unknown as Socket,
        { publicationId: 5 },
      ),
    ).resolves.toEqual({ status: 'error', message: 'Unauthorized' });

    expect(client.join).not.toHaveBeenCalled();
  });
});

describe('EventsService publication updates', () => {
  it('emits publication:updated only to the publication room', () => {
    const emit = jest.fn();
    const to = jest.fn().mockReturnValue({ emit });
    const service = new EventsService();
    service.setServer({ to } as never);

    service.emitPublicationUpdated(5, 'COMMENT_CREATED', { id: 10 });

    expect(to).toHaveBeenCalledWith('publication:5');
    expect(to).toHaveBeenCalledTimes(1);
    expect(emit).toHaveBeenCalledWith('publication:updated', {
      eventType: 'COMMENT_CREATED',
      publicationId: 5,
      payload: { id: 10 },
    });
  });
});
