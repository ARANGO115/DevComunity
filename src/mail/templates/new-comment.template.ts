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

export function newCommentTemplate(
  postTitle: string,
  commenterName: string,
  excerpt: string,
): string {
  return `
    <!doctype html>
    <html lang="es">
      <body style="margin: 0; padding: 0; background-color: #f3f4f6; color: #1f2937; font-family: Arial, Helvetica, sans-serif;">
        <div style="display: none; max-height: 0; overflow: hidden; opacity: 0; color: transparent;">${escapeHtml(commenterName)} comentó en ${escapeHtml(postTitle)}.</div>
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="width: 100%; background-color: #f3f4f6; border-collapse: collapse;">
          <tr>
            <td align="center" style="padding: 32px 16px;">
              <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width: 100%; max-width: 600px; border: 1px solid #e5e7eb; border-radius: 12px; background-color: #ffffff; border-collapse: separate; overflow: hidden;">
                <tr>
                  <td style="padding: 24px 32px; background-color: #4f46e5; color: #ffffff;">
                    <div style="font-size: 13px; font-weight: bold; letter-spacing: 1px;">DevCommunity</div>
                    <h1 style="margin: 12px 0 0; font-size: 23px; line-height: 1.3; color: #ffffff;">Tienes un nuevo comentario</h1>
                  </td>
                </tr>
                <tr>
                  <td style="padding: 28px 32px;">
                    <p style="margin: 0 0 8px; font-size: 16px; line-height: 1.6;">
                      <strong style="color: #4338ca;">${escapeHtml(commenterName)}</strong> comentó en tu publicación:
                    </p>
                    <p style="margin: 0 0 20px; color: #6b7280; font-size: 14px; line-height: 1.5;">
                      ${escapeHtml(postTitle)}
                    </p>
                    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="width: 100%; border-collapse: collapse;">
                      <tr>
                        <td style="padding: 18px 20px; border-left: 4px solid #6366f1; border-radius: 4px; background-color: #f5f3ff; color: #374151; font-size: 15px; line-height: 1.7; white-space: pre-wrap; overflow-wrap: anywhere;">
                          ${escapeHtml(excerpt)}
                        </td>
                      </tr>
                    </table>
                    <p style="margin: 24px 0 0; color: #6b7280; font-size: 13px; line-height: 1.5;">
                      Entra en DevCommunity para continuar la conversación.
                    </p>
                  </td>
                </tr>
                <tr>
                  <td style="padding: 18px 32px; border-top: 1px solid #e5e7eb; background-color: #f9fafb; color: #6b7280; font-size: 12px; line-height: 1.5;">
                    Recibes este correo porque alguien comentó en una publicación tuya.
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
