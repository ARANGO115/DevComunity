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
    ? `<p style="margin: 20px 0 0; padding: 14px; border-left: 4px solid #d97706; background: #fff7ed;">
        La publicación y sus comentarios y reacciones asociados se eliminaron en cascada.
      </p>`
    : "";

  return `
    <!doctype html>
    <html lang="es">
      <body style="margin: 0; padding: 24px; background: #f3f4f6; font-family: Arial, sans-serif; color: #1f2937;">
        <main style="max-width: 600px; margin: 0 auto; overflow: hidden; border: 1px solid #d1d5db; border-top: 5px solid #4f46e5; border-radius: 8px; background: #ffffff;">
          <header style="padding: 24px 28px; background: #eef2ff; border-bottom: 1px solid #d1d5db;">
            <div style="font-size: 13px; font-weight: bold; letter-spacing: 1.5px; color: #4338ca;">DevCommunity</div>
            <h1 style="margin: 10px 0 0; font-size: 22px;">Aviso de moderación de contenido</h1>
          </header>
          <section style="padding: 24px 28px;">
            <p>Te informamos que el siguiente contenido fue retirado:</p>
            <table role="presentation" style="width: 100%; border-collapse: collapse;">
              <tr>
                <th align="left" style="padding: 10px 0; border-bottom: 1px solid #e5e7eb;">Tipo</th>
                <td style="padding: 10px 0; border-bottom: 1px solid #e5e7eb;">${escapeHtml(details.contentType)}</td>
              </tr>
              <tr>
                <th align="left" style="padding: 10px 0; border-bottom: 1px solid #e5e7eb;">Referencia</th>
                <td style="padding: 10px 0; border-bottom: 1px solid #e5e7eb;">${escapeHtml(details.reference)}</td>
              </tr>
              <tr>
                <th align="left" style="padding: 10px 0; border-bottom: 1px solid #e5e7eb;">Rol ejecutor</th>
                <td style="padding: 10px 0; border-bottom: 1px solid #e5e7eb;">${escapeHtml(details.executorRole)}</td>
              </tr>
              <tr>
                <th align="left" style="padding: 10px 0;">Fecha y hora</th>
                <td style="padding: 10px 0;"><time datetime="${timestamp}">${timestamp} UTC</time></td>
              </tr>
            </table>
            ${cascadeNotice}
            <p style="margin: 24px 0 0; font-size: 13px; color: #6b7280;">Este correo es un comprobante informativo de la acción realizada.</p>
          </section>
        </main>
      </body>
    </html>
  `;
}
