import {
	BadRequestException,
	ForbiddenException,
	Injectable,
	Logger,
	NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { UserRole } from '../common/enums/user-role.enum';
import { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface';
import { EventsGateway } from '../events/events.gateway';
import { MailService } from '../mail/mail.service';
import { User } from '../users/entities/user.entity';
import { CreatePublicacionDto } from './dto/create-publicacion.dto';
import { UpdatePublicacionDto } from './dto/update-publicacion.dto';
import { Publicacion } from './entities/publicacion.entity';

@Injectable()
export class PublicacionesService {
	private readonly logger = new Logger(PublicacionesService.name);

	constructor(
		@InjectRepository(Publicacion)
		private readonly publicacionesRepository: Repository<Publicacion>,
		private readonly mailService: MailService,
		private readonly eventsGateway: EventsGateway,
	) {}

	async create(
		dto: CreatePublicacionDto,
		author: AuthenticatedUser,
	): Promise<Publicacion> {
		const publicacion = this.publicacionesRepository.create({
			title: dto.title,
			content: dto.content,
			author: { id: author.id } as User,
		});
		const saved = await this.publicacionesRepository.save(publicacion);
		return this.findOne(saved.id);
	}

	findAll(): Promise<Publicacion[]> {
		return this.publicacionesRepository
			.createQueryBuilder('publication')
			.leftJoin('publication.author', 'author')
			.select([
				'publication.id',
				'publication.title',
				'publication.content',
				'publication.createdAt',
			])
			.addSelect(['author.id', 'author.name'])
			.orderBy('publication.createdAt', 'DESC')
			.addOrderBy('publication.id', 'DESC')
			.getMany();
	}

	async findOne(id: number): Promise<Publicacion> {
		const publicacion = await this.publicacionesRepository
			.createQueryBuilder('publication')
			.leftJoin('publication.author', 'author')
			.select([
				'publication.id',
				'publication.title',
				'publication.content',
				'publication.createdAt',
			])
			.addSelect(['author.id', 'author.name'])
			.where('publication.id = :id', { id })
			.getOne();

		if (!publicacion) {
			throw new NotFoundException('Publicación no encontrada.');
		}

		return publicacion;
	}

	async update(
		id: number,
		dto: UpdatePublicacionDto,
		user: AuthenticatedUser,
	): Promise<Publicacion> {
		if (Object.keys(dto).length === 0) {
			throw new BadRequestException(
				'Debe proporcionar al menos un campo para actualizar.',
			);
		}

		const publicacion = await this.findOne(id);
		if (publicacion.author.id !== user.id && user.role !== UserRole.ADMIN) {
			throw new ForbiddenException(
				'No tienes permiso para editar esta publicación.',
			);
		}

		Object.assign(publicacion, dto);
		return this.publicacionesRepository.save(publicacion);
	}

	async remove(id: number, user: AuthenticatedUser): Promise<void> {
		const publicacion = await this.publicacionesRepository.findOne({
			where: { id },
			relations: { author: true },
		});
		if (!publicacion) {
			throw new NotFoundException('Publicación no encontrada.');
		}

		const isAuthor = publicacion.author.id === user.id;
		const executorRole =
			user.role === UserRole.MODERADOR
				? UserRole.MODERADOR
				: user.role === UserRole.ADMIN
					? UserRole.ADMIN
					: undefined;
		const canDelete = isAuthor || executorRole !== undefined;
		if (!canDelete) {
			throw new ForbiddenException(
				'No tienes permiso para eliminar esta publicación.',
			);
		}

		await this.publicacionesRepository.remove(publicacion);
		if (!isAuthor && executorRole !== undefined) {
			try {
				await this.mailService.sendModerationNotice(publicacion.author.email, {
					contentType: 'publicación',
					reference: publicacion.title,
					executorRole,
					deletedAt: new Date(),
					cascadeDeletion: true,
				});
			} catch (error) {
				this.logger.error(
					`No se pudo enviar el comprobante de moderación para la publicación ${id}.`,
					error instanceof Error ? error.stack : String(error),
				);
			}

			this.eventsGateway.emitModerationAlert(publicacion.author.id, {
				entityType: 'publication',
				entityId: id,
				action: 'DELETED',
				moderatedByRole: executorRole,
				timestamp: new Date().toISOString(),
			});
		}
	}
}