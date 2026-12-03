import { UserRole } from "../../common/enums/user-role.enum";

export type ModeratedContentType = "publicación" | "comentario";

export interface ModerationNoticeDetails {
  contentType: ModeratedContentType;
  reference: string;
  executorRole: UserRole.MODERADOR | UserRole.ADMIN;
  deletedAt: Date;
  cascadeDeletion: boolean;
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => {
    const entities: Record<string, string> = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    };
    return entities[character];
  });
}

export function moderationNoticeTemplate(
  details: ModerationNoticeDetails,
): string {
  const timestamp = details.deletedAt.toISOString();
  const cascadeNotice = details.cascadeDeletion
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="width: 100%; margin-top: 22px; border-collapse: collapse;">
        <tr>
          <td style="padding: 14px 16px; border-left: 4px solid #d97706; border-radius: 4px; background-color: #fff7ed; color: #9a3412; font-size: 14px; line-height: 1.6;">
            La publicación y sus comentarios y reacciones asociados se eliminaron en cascada.
          </td>
        </tr>
      </table>`
    : "";

  return `
    <!doctype html>
    <html lang="es">
      <body style="margin: 0; padding: 0; background-color: #f3f4f6; color: #1f2937; font-family: Arial, Helvetica, sans-serif;">
        <div style="display: none; max-height: 0; overflow: hidden; opacity: 0; color: transparent;">Aviso: se retiró contenido de tu cuenta de DevCommunity.</div>
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="width: 100%; background-color: #f3f4f6; border-collapse: collapse;">
          <tr>
            <td align="center" style="padding: 32px 16px;">
              <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width: 100%; max-width: 600px; border: 1px solid #e5e7eb; border-radius: 12px; background-color: #ffffff; border-collapse: separate; overflow: hidden;">
                <tr>
                  <td style="padding: 24px 32px; background-color: #4f46e5; color: #ffffff;">
                    <div style="font-size: 13px; font-weight: bold; letter-spacing: 1px;">DevCommunity</div>
                    <h1 style="margin: 12px 0 0; font-size: 23px; line-height: 1.3; color: #ffffff;">Aviso de moderación</h1>
                  </td>
                </tr>
                <tr>
                  <td style="padding: 28px 32px;">
                    <p style="margin: 0 0 20px; color: #374151; font-size: 15px; line-height: 1.6;">
                      Te informamos que un elemento de tu cuenta fue retirado por el equipo de moderación. Aquí tienes los detalles:
                    </p>
                    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="width: 100%; border: 1px solid #e5e7eb; border-radius: 8px; border-collapse: separate;">
                      <tr>
                        <th align="left" style="width: 34%; padding: 12px 14px; border-bottom: 1px solid #e5e7eb; background-color: #f9fafb; color: #6b7280; font-size: 13px;">Contenido</th>
                        <td style="padding: 12px 14px; border-bottom: 1px solid #e5e7eb; color: #1f2937; font-size: 14px;">${escapeHtml(details.contentType)}</td>
                      </tr>
                      <tr>
                        <th align="left" style="padding: 12px 14px; border-bottom: 1px solid #e5e7eb; background-color: #f9fafb; color: #6b7280; font-size: 13px;">Referencia</th>
                        <td style="padding: 12px 14px; border-bottom: 1px solid #e5e7eb; color: #1f2937; font-size: 14px; line-height: 1.5; overflow-wrap: anywhere;">${escapeHtml(details.reference)}</td>
                      </tr>
                      <tr>
                        <th align="left" style="padding: 12px 14px; border-bottom: 1px solid #e5e7eb; background-color: #f9fafb; color: #6b7280; font-size: 13px;">Acción realizada por</th>
                        <td style="padding: 12px 14px; border-bottom: 1px solid #e5e7eb; color: #1f2937; font-size: 14px;">${escapeHtml(details.executorRole)}</td>
                      </tr>
                      <tr>
                        <th align="left" style="padding: 12px 14px; background-color: #f9fafb; color: #6b7280; font-size: 13px;">Fecha y hora</th>
                        <td style="padding: 12px 14px; color: #1f2937; font-size: 14px;"><time datetime="${timestamp}">${timestamp} UTC</time></td>
                      </tr>
                    </table>
                    ${cascadeNotice}
                    <p style="margin: 24px 0 0; color: #6b7280; font-size: 13px; line-height: 1.6;">
                      Este correo es un comprobante informativo de una acción de moderación. Si necesitas más información, contacta con el equipo de DevCommunity.
                    </p>
                  </td>
                </tr>
                <tr>
                  <td style="padding: 18px 32px; border-top: 1px solid #e5e7eb; background-color: #f9fafb; color: #6b7280; font-size: 12px; line-height: 1.5;">
                    Mensaje automático de DevCommunity. Por favor, no respondas directamente a este correo.
                  </td>
                </tr>
              </table>
            </td>
          </tr>
        </table>
      </body>
    </html>
  `;
}
