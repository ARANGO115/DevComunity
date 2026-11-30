import {
  ConnectedSocket,
  OnGatewayConnection,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { JwtService } from '@nestjs/jwt';
import { Server, Socket } from 'socket.io';
import { UserRole } from '../common/enums/user-role.enum';
import { ModerationAlertPayload } from './interfaces/moderation-alert.interface';

interface SocketUser {
  id: number;
  role: UserRole;
}

@WebSocketGateway({ cors: { origin: '*' } })
export class EventsGateway implements OnGatewayConnection {
  @WebSocketServer()
  server: Server;

  constructor(private readonly jwtService: JwtService) {}

  async handleConnection(client: Socket): Promise<void> {
    try {
      const authToken = client.handshake.auth?.token as string | undefined;
      const headerAuth = client.handshake.headers?.authorization;
      const token =
        authToken ??
        (typeof headerAuth === 'string' && headerAuth.startsWith('Bearer ')
          ? headerAuth.slice(7)
          : undefined);

      if (!token) {
        client.emit('exception', { status: 'error', message: 'Unauthorized' });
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
        client.emit('exception', { status: 'error', message: 'Unauthorized' });
        client.disconnect();
        return;
      }

      client.data.user = {
        id: userId,
        role: payload.role,
      } satisfies SocketUser;

      await client.join(`user:${userId}`);
    } catch {
      client.emit('exception', { status: 'error', message: 'Unauthorized' });
      client.disconnect();
    }
  }

  @SubscribeMessage('join:moderators')
  async handleJoinModerators(@ConnectedSocket() client: Socket) {
    const user = client.data.user as SocketUser | undefined;
    const isAllowed =
      user?.role === UserRole.MODERADOR || user?.role === UserRole.ADMIN;

    if (!isAllowed) {
      client.emit('exception', {
        status: 'error',
        message: 'Forbidden',
      });
      return;
    }

    await client.join('role:moderators');
    return { status: 'ok', room: 'role:moderators' };
  }

  emitModerationAlert(authorId: number, payload: ModerationAlertPayload): void {
    this.server
      .to(`user:${authorId}`)
      .to('role:moderators')
      .emit('moderation:alert', payload);
  }
}