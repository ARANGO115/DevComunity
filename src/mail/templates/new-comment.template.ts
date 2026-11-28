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
      <body style="font-family: Arial, sans-serif; color: #222;">
        <h1>Nuevo comentario en tu publicación</h1>
        <p><strong>${escapeHtml(commenterName)}</strong> comentó en <strong>${escapeHtml(postTitle)}</strong>:</p>
        <blockquote>${escapeHtml(excerpt)}</blockquote>
      </body>
    </html>
  `;
}
