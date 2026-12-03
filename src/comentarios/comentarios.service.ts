import {
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import { AuthenticatedUser } from "../common/interfaces/authenticated-user.interface";
import { UserRole } from "../common/enums/user-role.enum";
import { EventsService } from "../events/events.service";
import { PUBLICATION_EVENT_TYPES } from "../events/interfaces/publication-updated.interface";
import { EventsGateway } from "../events/events.gateway";
import { MailService } from "../mail/mail.service";
import { Publicacion } from "../publicaciones/entities/publicacion.entity";
import { ComentarioResponseDto } from "./dto/comentario-response.dto";
import { CreateComentarioDto } from "./dto/create-comentario.dto";
import { UpdateComentarioDto } from "./dto/update-comentario.dto";
import { Comentario } from "./entities/comentario.entity";

@Injectable()
export class ComentariosService {
  private readonly logger = new Logger(ComentariosService.name);

  constructor(
    @InjectRepository(Comentario)
    private readonly comentariosRepository: Repository<Comentario>,
    @InjectRepository(Publicacion)
    private readonly publicacionesRepository: Repository<Publicacion>,
    private readonly mailService: MailService,
    private readonly eventsService: EventsService,
    private readonly eventsGateway: EventsGateway,
  ) {}

  async create(
    publicationId: number,
    dto: CreateComentarioDto,
    author: AuthenticatedUser,
  ): Promise<ComentarioResponseDto> {
    const publicacion = await this.findPublicationOrThrow(publicationId);

    const comentario = this.comentariosRepository.create({
      content: dto.content,
      publication: { id: publicationId },
      author: { id: author.id },
    });
    const savedComentario = await this.comentariosRepository.save(comentario);
    const response = this.toResponse(
      await this.findCommentOrThrow(savedComentario.id),
    );
    this.eventsService.emitPublicationUpdated(
      publicationId,
      PUBLICATION_EVENT_TYPES.COMMENT_CREATED,
      response,
    );

    if (publicacion.author.id !== author.id) {
      void this.mailService
        .sendNewCommentNotification(
          publicacion.author.email,
          publicacion.title,
          author.name,
          dto.content.slice(0, 200),
        )
        .catch((error: unknown) => {
          this.logger.error(
            `No se pudo enviar la notificación de comentario para la publicación ${publicationId}.`,
            error instanceof Error ? error.stack : String(error),
          );
        });
    }

    return response;
  }

  async findByPublication(
    publicationId: number,
  ): Promise<ComentarioResponseDto[]> {
    await this.ensurePublicationExists(publicationId);
    const comentarios = await this.comentariosRepository.find({
      where: { publication: { id: publicationId } },
      relations: { author: true, publication: true },
      order: { createdAt: "ASC", id: "ASC" },
    });
    return comentarios.map((comentario) => this.toResponse(comentario));
  }

  async update(
    id: number,
    dto: UpdateComentarioDto,
    user: AuthenticatedUser,
  ): Promise<ComentarioResponseDto> {
    const comentario = await this.findCommentOrThrow(id);
    this.ensureAuthor(comentario, user);

    comentario.content = dto.content;
    await this.comentariosRepository.save(comentario);
    return this.toResponse(await this.findCommentOrThrow(comentario.id));
  }

  async remove(id: number, user: AuthenticatedUser): Promise<void> {
    const comentario = await this.findCommentOrThrow(id);
    const isAuthor = comentario.author.id === user.id;
    const executorRole =
      user.role === UserRole.MODERADOR
        ? UserRole.MODERADOR
        : user.role === UserRole.ADMIN
          ? UserRole.ADMIN
          : undefined;
    if (!isAuthor && executorRole === undefined) {
      throw new ForbiddenException(
        "Solo el autor, un moderador o un administrador puede eliminar este comentario.",
      );
    }

    const commentId = comentario.id;
    const publicationId = comentario.publication.id;
    const publicationTitle =
      comentario.publication.title?.trim() || `Publicación #${publicationId}`;
    const authorId = comentario.author.id;
    const authorEmail = comentario.author.email;

    await this.comentariosRepository.softRemove(comentario);
    this.eventsService.emitCommentDeleted(publicationId, authorId, commentId);
    if (!isAuthor && executorRole !== undefined) {
      const deletedAt = new Date();
      this.eventsGateway.emitModerationAlert(authorId, {
        entityType: "comment",
        entityId: commentId,
        action: "DELETED",
        moderatedByRole: executorRole,
        timestamp: deletedAt.toISOString(),
      });

      void this.mailService
        .sendModerationNotice(authorEmail, {
          contentType: "comentario",
          reference: `Comentario #${commentId} en «${publicationTitle}»`,
          executorRole,
          deletedAt,
          cascadeDeletion: false,
        })
        .catch((error: unknown) => {
          this.logger.error(
            `No se pudo enviar el comprobante de moderación para el comentario ${commentId}.`,
            error instanceof Error ? error.stack : String(error),
          );
        });
    }
  }

  private async ensurePublicationExists(publicationId: number): Promise<void> {
    const publicacion = await this.publicacionesRepository.findOneBy({
      id: publicationId,
    });
    if (!publicacion) {
      throw new NotFoundException("La publicación no existe.");
    }
  }

  private async findPublicationOrThrow(
    publicationId: number,
  ): Promise<Publicacion> {
    const publicacion = await this.publicacionesRepository.findOne({
      where: { id: publicationId },
      relations: { author: true },
    });
    if (!publicacion) {
      throw new NotFoundException("La publicación no existe.");
    }

    return publicacion;
  }

  private async findCommentOrThrow(id: number): Promise<Comentario> {
    const comentario = await this.comentariosRepository.findOne({
      where: { id },
      relations: { author: true, publication: true },
    });
    if (!comentario) {
      throw new NotFoundException("El comentario no existe.");
    }

    return comentario;
  }

  private ensureAuthor(comentario: Comentario, user: AuthenticatedUser): void {
    if (comentario.author.id !== user.id) {
      throw new ForbiddenException("No puedes editar un comentario ajeno.");
    }
  }

  private toResponse(comentario: Comentario): ComentarioResponseDto {
    return {
      id: comentario.id,
      content: comentario.content,
      publicationId: comentario.publication.id,
      author: {
        id: comentario.author.id,
        name: comentario.author.name,
      },
      createdAt: comentario.createdAt,
    };
  }
}
