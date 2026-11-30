export interface ModerationAlertPayload {
  entityType: 'publication' | 'comment';
  entityId: number;
  action: 'DELETED';
  moderatedByRole: 'MODERADOR' | 'ADMIN';
  timestamp: string;
}