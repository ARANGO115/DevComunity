# DevCommunity

API REST tipo foro para publicaciones, comentarios y likes, desarrollada con NestJS, TypeScript, TypeORM y MySQL.

## Requisitos

- Node.js compatible con la versión de NestJS del proyecto.
- npm.
- MySQL.
- Git.

## Preparación local

1. Clona el repositorio y entra en su carpeta.
2. Instala las dependencias:

   ```bash
   npm install
   ```

3. Copia `.env.example` como `.env` y configura tus valores locales.
4. Crea la base de datos indicada por `DB_DATABASE` y configura el usuario de MySQL.
5. Revisa la configuración real de TypeORM y ejecuta las migraciones o el procedimiento de base de datos definido por el proyecto.
6. Inicia el modo desarrollo:

   ```bash
   npm run start:dev
   ```

Consulta `package.json` antes de usar comandos si los scripts del repositorio tienen otros nombres.

## Laboratorio local de Socket.IO

Con la API en ejecución, abre `http://localhost:<PORT>/ws-demo/` (usa el puerto
configurado en `.env`; normalmente es `3000`). Inicia sesión con cuentas de
prueba en dos pestañas para observar la sincronización en vivo. La sesión se
conserva en `sessionStorage` por pestaña: sobrevive a una recarga, pero se
descarta al cerrar esa pestaña.

- Selecciona una publicación existente o crea una publicación de prueba.
- Los comentarios nuevos y eliminados se sincronizan automáticamente en
  `publication:updated`; no hace falta actualizar la página.
- Al eliminar un comentario, este queda archivado en MySQL con su contenido y
  `deletedAt`; no aparece en las consultas normales. El borrado de la publicación
  sigue eliminando sus comentarios en cascada.
- El autor y los roles `MODERADOR`/`ADMIN` ven la acción de eliminar; el servidor
  sigue validando los permisos y rechaza intentos no autorizados.
- Los moderadores y administradores pueden suscribirse a `moderation:alert`.
- Para Apache, usa el mismo origen para la interfaz, la API y `/socket.io/`
  mediante proxy inverso. Consulta [apache-ws-demo.conf.example](./docs/apache-ws-demo.conf.example).
  Si el frontend y la API tienen orígenes distintos, configura la URL de API en
  el formulario y permite el origen del frontend en `CORS_ORIGINS`.

El registro público crea usuarios `USUARIO`; para probar moderación utiliza una
cuenta de moderador o administrador de prueba ya configurada. No uses cuentas ni
contraseñas reales en una demo.

En Apache, el proxy inverso debe dirigir `/auth`, `/publications`, `/comments`
y `/socket.io/` a NestJS, conservando las actualizaciones WebSocket. En `.env`,
`CORS_ORIGINS` debe incluir el origen exacto del navegador incluso si el proxy
mantiene la interfaz y la API bajo el mismo host. El formulario del laboratorio
permite indicar una URL de API distinta cuando no se usa proxy.
El ejemplo [apache-ws-demo.conf.example](./docs/apache-ws-demo.conf.example)
requiere reemplazar la ruta y el puerto, habilitar los módulos indicados y
configurar el nombre local en el archivo `hosts` o usar un dominio real.

## Documentación de la API

Swagger está disponible en `/api/docs`, según la configuración de `src/main.ts`.
Los endpoints de likes son:
`POST /publications/:publicationId/likes`, `DELETE
/publications/:publicationId/likes` y `GET
/publications/:publicationId/likes/count`. Las escrituras requieren un bearer
token emitido por autenticación.

### Inicializar el primer administrador

1. Aplica las migraciones pendientes con `npm run migration:run`. En una base
   existente, revisa antes el historial y respalda los datos.
2. Genera un código secreto con
   `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`.
   Configúralo en el entorno como `ADMIN_BOOTSTRAP_CODE`; no lo compartas ni lo
   subas a Git. Si la variable está ausente, la inicialización está desactivada.
3. Inicia la API y abre Swagger en `/api/docs` mediante HTTPS fuera del entorno
   local. En `POST /auth/bootstrap-admin`, introduce el valor de
   `ADMIN_BOOTSTRAP_CODE` en el campo `x-bootstrap-secret`.
4. Envía la solicitud con nombre, correo y contraseña. El código se envía en
   esa cabecera, solo para esta ruta; no se usa el botón **Authorize**. La
   contraseña se guarda como hash. El código solo puede usarse si no existe un
   administrador y no se ha utilizado antes, incluso si luego se elimina esa
   cuenta. Una transacción protege el uso único entre solicitudes simultáneas.
5. Elimina el código de las variables del despliegue y reinicia. Inicia sesión
   normalmente en `POST /auth/login` para obtener un JWT de usuario.

El código de inicialización no es un JWT ni sustituye al JWT de acceso; no
caduca, por lo que debe mantenerse secreto hasta usarlo. No registres las
credenciales ni el encabezado secreto en la aplicación o proxies. La creación no ocurre
automáticamente al arrancar: requiere el canje en Swagger. Restaurar una copia
anterior de la base también restaura el estado de uso del código. La migración
de inicialización no permite revertirse, para no borrar ese estado de uso.

## Documentos de equipo

- `.github/copilot-instructions.md`: contexto y reglas compartidas para Copilot.
- `CONTRATO_INTEGRACION.md`: acuerdos de entidades, roles, rutas y relaciones.
- `Caso Práctico 4.pdf`: enunciado original del ejercicio, si el equipo lo conserva en el repositorio.
- `Análisis e implementación DevCommunity.txt`: guía general de implementación, si el equipo la conserva en el repositorio.

## Responsabilidades del equipo

- Integrante 1: usuarios, autenticación, JWT y roles.
- Integrante 2: publicaciones.
- Integrante 3: comentarios.
- Integrante 4: likes, revisión del modelo de datos, documentación y apoyo de integración.

Cada integrante debe trabajar sobre una copia actualizada del repositorio y respetar el contrato compartido.

La migración `CreatePublicationsCommentsAndReactions` crea las tablas
compartidas de publicaciones, comentarios y likes/reacciones. La migración
`AddCommentSoftDeletion` agrega el archivado lógico de comentarios. Deben
ejecutarse después de `CreateUsersAndRoles`, sin activar la sincronización
destructiva de TypeORM. Aplica las migraciones pendientes con
`npm run migration:run`.

## Seguridad

- Configura `CORS_ORIGINS` en `.env` con los orígenes permitidos separados por
  comas, por ejemplo `http://localhost:3000,https://ejemplo.com`. La aplicación
  requiere al menos un origen y compara cada origen exactamente. CORS permite
  solo los métodos `GET`, `POST`, `PATCH` y `DELETE` y las cabeceras
  `Authorization` y `Content-Type`; la ruta de inicialización de administrador
  permite también `x-bootstrap-secret`. Las solicitudes sin `Origin` no se
  restringen por CORS; la autenticación y autorización siguen siendo necesarias.
- Límite por IP y ruta en una ventana de 60 segundos: 60 peticiones por
  defecto, 5 en `POST /auth/login` y 15 en `POST /publications` y
  `POST /publications/:publicationId/comments`. Las peticiones inválidas
  también cuentan. Al exceder el límite se responde con HTTP 429 y las
  cabeceras `Retry-After` y `X-RateLimit-Remaining: 0`.
- Los contadores se guardan en memoria por instancia y se reinician al
  reiniciar el servidor; en despliegues con varias instancias se necesita
  almacenamiento compartido. Detrás de un proxy confiable debe configurarse
  Express para identificar la IP real sin confiar en cabeceras de clientes.
- Para comprobar el límite en Postman o Insomnia, envía seis solicitudes
  `POST /auth/login` en menos de 60 segundos desde la misma IP. Las primeras
  cinco deben procesarse normalmente (por ejemplo, con 401 si las credenciales
  son inválidas) y la sexta debe devolver 429 y las cabeceras indicadas.
- No subas `.env` ni secretos.
- No uses contraseñas reales en documentación.
- No ejecutes migraciones destructivas sobre bases de datos con información que debas conservar.
- Verifica pruebas y compilación antes de declarar una tarea terminada.
