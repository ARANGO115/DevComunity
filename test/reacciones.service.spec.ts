import {
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { QueryFailedError, Repository } from 'typeorm';
import { EventsService } from '../src/events/events.service';
import { PUBLICATION_EVENT_TYPES } from '../src/events/interfaces/publication-updated.interface';
import { Publicacion } from '../src/publicaciones/entities/publicacion.entity';
import { Reaccion } from '../src/reacciones/entities/reaccion.entity';
import { ReaccionesService } from '../src/reacciones/reacciones.service';

describe('ReaccionesService', () => {
  let service: ReaccionesService;
  let reaccionesRepository: {
    create: jest.Mock;
    save: jest.Mock;
    delete: jest.Mock;
    count: jest.Mock;
  };
  let publicacionesRepository: { findOne: jest.Mock };
  let eventsService: { emitPublicationUpdated: jest.Mock };

  beforeEach(() => {
    reaccionesRepository = {
      create: jest.fn((value) => value),
      save: jest.fn(async (value) => ({ id: 1, ...value })),
      delete: jest.fn(async () => ({ affected: 1 })),
      count: jest.fn(async () => 3),
    };
    publicacionesRepository = {
      findOne: jest.fn(async () => ({ id: 7 })),
    };
    eventsService = {
      emitPublicationUpdated: jest.fn(),
    };
    service = new ReaccionesService(
      reaccionesRepository as unknown as Repository<Reaccion>,
      publicacionesRepository as unknown as Repository<Publicacion>,
      eventsService as unknown as EventsService,
    );
  });

  it('rejects a like when the publication does not exist', async () => {
    publicacionesRepository.findOne.mockResolvedValueOnce(null);

    await expect(service.create(7, 11)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(reaccionesRepository.save).not.toHaveBeenCalled();
    expect(eventsService.emitPublicationUpdated).not.toHaveBeenCalled();
  });

  it('translates a database duplicate into a conflict', async () => {
    reaccionesRepository.save.mockRejectedValueOnce(
      new QueryFailedError(
        'INSERT INTO reacciones',
        [],
        Object.assign(new Error('duplicate'), { code: 'ER_DUP_ENTRY' }),
      ),
    );

    await expect(service.create(7, 11)).rejects.toBeInstanceOf(
      ConflictException,
    );
  });

  it('removes only the authenticated user like', async () => {
    await service.remove(7, 11);

    expect(reaccionesRepository.delete).toHaveBeenCalledWith({
      publication: { id: 7 },
      user: { id: 11 },
    });
    expect(eventsService.emitPublicationUpdated).toHaveBeenCalledWith(
      7,
      PUBLICATION_EVENT_TYPES.REACTION_REMOVED,
      { publicationId: 7, userId: 11 },
    );
  });

  it('emits a reaction added event when the like is saved', async () => {
    await service.create(7, 11);

    expect(eventsService.emitPublicationUpdated).toHaveBeenCalledWith(
      7,
      PUBLICATION_EVENT_TYPES.REACTION_ADDED,
      expect.objectContaining({
        id: 1,
        user: { id: 11 },
        publication: { id: 7 },
      }),
    );
  });

  it('returns the total likes after checking the publication', async () => {
    await expect(service.count(7)).resolves.toEqual({
      publicationId: 7,
      count: 3,
    });
  });
});
