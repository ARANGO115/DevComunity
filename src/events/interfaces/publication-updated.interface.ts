export const PUBLICATION_EVENT_TYPES = {
  COMMENT_CREATED: "COMMENT_CREATED",
  COMMENT_DELETED: "COMMENT_DELETED",
  REACTION_ADDED: "REACTION_ADDED",
  REACTION_REMOVED: "REACTION_REMOVED",
} as const;

export type PublicationEventType =
  (typeof PUBLICATION_EVENT_TYPES)[keyof typeof PUBLICATION_EVENT_TYPES];

export interface PublicationUpdatedEvent<TPayload = unknown> {
  eventType: PublicationEventType | string;
  publicationId: number;
  payload: TPayload;
}
