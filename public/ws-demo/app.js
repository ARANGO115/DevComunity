(() => {
  const SESSION_KEY = "devcommunity-ws-demo-session";
  const API_BASE_KEY = "devcommunity-ws-demo-api";
  const el = (selector) => document.querySelector(selector);
  const ui = {
    connection: el("#connection"),
    identity: el("#identity"),
    loginCard: el("#login-card"),
    loginForm: el("#login-form"),
    logout: el("#logout"),
    feed: el("#feed"),
    publicationSelect: el("#publication-select"),
    publicationForm: el("#publication-form"),
    postTitle: el("#post-title-display"),
    postContent: el("#post-content-display"),
    postAuthor: el("#post-author"),
    postAvatar: el("#post-avatar"),
    postCard: el("#post-card"),
    noPublications: el("#no-publications"),
    comments: el("#comments"),
    commentCount: el("#comment-count"),
    commentForm: el("#comment-form"),
    commentContent: el("#comment-content"),
    apiUrl: el("#api-url"),
    myAvatar: el("#my-avatar"),
    notice: el("#notice"),
    toast: el("#toast"),
  };

  let apiBase = window.location.origin;
  let session = null;
  let socket = null;
  let socketClientPromise = null;
  let publicationId = null;
  let comments = [];
  let toastTimer;

  function initials(name = "") {
    return name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0].toUpperCase())
      .join("");
  }

  function showNotice(message, isError = false) {
    ui.notice.textContent = message;
    ui.notice.classList.toggle("hidden", !message);
    ui.notice.classList.toggle("error", isError);
  }

  function showToast(message) {
    window.clearTimeout(toastTimer);
    ui.toast.textContent = message;
    ui.toast.classList.remove("hidden");
    toastTimer = window.setTimeout(
      () => ui.toast.classList.add("hidden"),
      3500,
    );
  }

  function setConnection(connected, message) {
    ui.connection.textContent = message;
    ui.connection.classList.toggle("connected", connected);
  }

  function readSessionStorage(key) {
    try {
      return window.sessionStorage.getItem(key);
    } catch {
      showNotice(
        "El navegador no permite guardar la sesión de esta pestaña.",
        true,
      );
      return null;
    }
  }

  function writeSessionStorage(key, value) {
    try {
      window.sessionStorage.setItem(key, value);
      return true;
    } catch {
      showNotice(
        "No se pudo guardar la sesión; seguirá activa hasta cerrar o recargar esta pestaña.",
        true,
      );
      return false;
    }
  }

  function removeSessionStorage(key) {
    try {
      window.sessionStorage.removeItem(key);
    } catch {
      showNotice("No se pudo limpiar el almacenamiento de esta pestaña.", true);
    }
  }

  function normalizeApiBase(value) {
    const url = new URL(value.trim(), window.location.origin);
    if (!["http:", "https:"].includes(url.protocol)) {
      throw new Error("La API debe usar HTTP o HTTPS.");
    }
    if (url.pathname !== "/" || url.search || url.hash) {
      throw new Error("Indica el origen de la API, sin rutas ni parámetros.");
    }
    return url.origin;
  }

  function loadSocketClient() {
    if (typeof window.io === "function") return Promise.resolve();
    if (socketClientPromise) return socketClientPromise;

    socketClientPromise = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = new URL("/socket.io/socket.io.js", apiBase).href;
      script.onload = () => {
        if (typeof window.io === "function") {
          resolve();
        } else {
          socketClientPromise = null;
          reject(new Error("El servidor no entregó el cliente Socket.IO."));
        }
      };
      script.onerror = () => {
        socketClientPromise = null;
        reject(new Error(`No se pudo cargar Socket.IO desde ${apiBase}.`));
      };
      document.head.append(script);
    });
    return socketClientPromise;
  }

  async function request(path, options = {}) {
    const headers = new Headers(options.headers || {});
    if (session?.access_token) {
      headers.set("Authorization", `Bearer ${session.access_token}`);
    }
    if (options.body !== undefined) {
      headers.set("Content-Type", "application/json");
    }

    const response = await fetch(`${apiBase}${path}`, {
      ...options,
      headers,
    });
    const text = await response.text();
    let data;
    if (text) {
      try {
        data = JSON.parse(text);
      } catch {
        data = text;
      }
    }

    if (!response.ok) {
      const message =
        data && typeof data === "object"
          ? Array.isArray(data.message)
            ? data.message.join(", ")
            : data.message
          : data;
      const error = new Error(message || `HTTP ${response.status}`);
      error.status = response.status;
      throw error;
    }
    return data;
  }

  function reportError(error) {
    if (error.status === 401 && session) {
      endSession("Tu sesión expiró. Inicia sesión otra vez.");
      return;
    }
    showNotice(
      `${error.message}${error.status ? ` (HTTP ${error.status})` : ""}`,
      true,
    );
  }

  function mayDelete(comment) {
    return Boolean(
      session &&
      (comment.author.id === session.user.id ||
        session.user.role === "MODERADOR" ||
        session.user.role === "ADMIN"),
    );
  }

  function renderComments() {
    ui.comments.replaceChildren();
    ui.commentCount.textContent = String(comments.length);

    if (!comments.length) {
      const empty = document.createElement("li");
      empty.className = "empty";
      empty.textContent = "Sé el primero en comentar.";
      ui.comments.append(empty);
      return;
    }

    for (const comment of comments) {
      const item = document.createElement("li");
      item.className = "comment";

      const avatar = document.createElement("div");
      avatar.className = "avatar comment-avatar";
      avatar.textContent = initials(comment.author.name) || "?";
      avatar.setAttribute("aria-hidden", "true");

      const main = document.createElement("div");
      main.className = "comment-main";
      const bubble = document.createElement("div");
      bubble.className = "comment-bubble";

      const author = document.createElement("strong");
      author.className = "comment-author";
      author.textContent = comment.author.name;
      const text = document.createElement("p");
      text.className = "comment-text";
      text.textContent = comment.content;
      bubble.append(author, text);

      const meta = document.createElement("div");
      meta.className = "comment-meta";
      const time = document.createElement("time");
      time.textContent = comment.createdAt
        ? new Date(comment.createdAt).toLocaleString()
        : "Ahora";
      meta.append(time);

      if (mayDelete(comment)) {
        const remove = document.createElement("button");
        remove.className = "delete-button";
        remove.type = "button";
        remove.textContent = "Eliminar";
        remove.addEventListener("click", () => {
          void deleteComment(comment);
        });
        meta.append(remove);
      }

      main.append(bubble, meta);
      item.append(avatar, main);
      ui.comments.append(item);
    }
  }

  function upsertComment(comment) {
    if (!comment || !Number.isInteger(Number(comment.id))) return;
    const index = comments.findIndex(
      (existing) => Number(existing.id) === Number(comment.id),
    );
    if (index < 0) comments.push(comment);
    else comments[index] = comment;
    renderComments();
  }

  async function loadComments() {
    if (!publicationId) {
      comments = [];
      renderComments();
      return;
    }
    comments = await request(`/publications/${publicationId}/comments`);
    renderComments();
  }

  function joinPublication() {
    if (!socket?.connected || !publicationId) return;
    socket.emit("joinPublication", { publicationId }, (result) => {
      if (result?.status === "ok") {
        setConnection(true, "En vivo");
      }
    });
  }

  async function connectSocket() {
    if (!session) return;
    try {
      await loadSocketClient();
    } catch (error) {
      setConnection(false, "Socket.IO no disponible");
      showNotice(error.message, true);
      return;
    }
    if (!session) return;

    socket?.disconnect();
    socket = window.io(apiBase, {
      auth: { token: session.access_token },
      autoConnect: false,
    });

    socket.on("connect", () => {
      setConnection(false, "Autenticando…");
    });
    socket.on("socket:ready", () => {
      if (!session) return;
      setConnection(true, "En vivo");
      joinPublication();
      if (["MODERADOR", "ADMIN"].includes(session.user.role)) {
        socket.emit("join:moderators", () => {});
      }
    });
    socket.on("disconnect", () => setConnection(false, "Desconectado"));
    socket.on("connect_error", (error) => {
      setConnection(false, "Error de conexión");
      showNotice(`Socket.IO: ${error.message}`, true);
    });
    socket.on("exception", (error) => {
      if (error?.message === "Unauthorized" && session) {
        endSession("Tu sesión expiró. Inicia sesión otra vez.");
        return;
      }
      if (error?.message === "Forbidden") {
        showNotice(
          "El servidor denegó el acceso a la sala de moderadores.",
          true,
        );
      } else {
        showNotice(error?.message || "Error de Socket.IO.", true);
      }
    });
    socket.on("publication:updated", (event) => {
      if (Number(event?.publicationId) !== publicationId) return;
      if (event.eventType === "COMMENT_CREATED") {
        upsertComment(event.payload);
        showToast("Nuevo comentario");
      } else if (event.eventType === "COMMENT_DELETED") {
        comments = comments.filter(
          (comment) => Number(comment.id) !== Number(event.payload?.id),
        );
        renderComments();
        showToast("Comentario eliminado");
      }
    });
    socket.on("moderation:alert", (alert) => {
      if (alert?.entityType === "comment") {
        showToast("Moderación eliminó un comentario");
      }
    });

    socket.connect();
  }

  async function selectPublication() {
    const previousId = publicationId;
    const selectedId = ui.publicationSelect.value;
    publicationId = selectedId ? Number(selectedId) : null;

    if (socket?.connected && previousId && previousId !== publicationId) {
      socket.emit("leavePublication", { publicationId: previousId });
    }

    const option = ui.publicationSelect.selectedOptions[0];
    ui.postCard.classList.toggle("hidden", !publicationId);
    ui.noPublications.classList.toggle("hidden", Boolean(publicationId));
    if (option && publicationId) {
      ui.postTitle.textContent = option.dataset.title;
      ui.postContent.textContent = option.dataset.content;
      ui.postAuthor.textContent = option.dataset.author || "DevCommunity";
      ui.postAvatar.textContent = initials(option.dataset.author) || "D";
    }

    try {
      await loadComments();
      joinPublication();
    } catch (error) {
      reportError(error);
    }
  }

  async function loadPublications(preferredId) {
    const publications = await request("/publications");
    ui.publicationSelect.replaceChildren();

    for (const publication of publications) {
      const option = document.createElement("option");
      option.value = publication.id;
      option.textContent = `#${publication.id} · ${publication.title}`;
      option.dataset.title = publication.title;
      option.dataset.content = publication.content;
      option.dataset.author = publication.author?.name || "";
      ui.publicationSelect.append(option);
    }

    if (!publications.length) {
      const option = document.createElement("option");
      option.value = "";
      option.textContent = "Sin publicaciones";
      ui.publicationSelect.append(option);
    } else {
      const chosen =
        publications.find((item) => item.id === Number(preferredId)) ||
        publications.find((item) => item.id === publicationId) ||
        publications[0];
      ui.publicationSelect.value = String(chosen.id);
    }
    await selectPublication();
  }

  async function deleteComment(comment) {
    if (!mayDelete(comment)) return;
    if (!window.confirm("¿Eliminar este comentario?")) return;
    try {
      await request(`/comments/${comment.id}`, { method: "DELETE" });
      comments = comments.filter((item) => item.id !== comment.id);
      renderComments();
      showNotice("Comentario eliminado.");
    } catch (error) {
      reportError(error);
    }
  }

  function showSession() {
    ui.loginCard.classList.add("hidden");
    ui.feed.classList.remove("hidden");
    ui.logout.classList.remove("hidden");
    ui.identity.textContent = `${session.user.name} · ${session.user.role}`;
    ui.myAvatar.textContent = initials(session.user.name) || "U";
  }

  function endSession(message) {
    socket?.disconnect();
    socket = null;
    session = null;
    publicationId = null;
    comments = [];
    removeSessionStorage(SESSION_KEY);
    ui.identity.textContent = "";
    ui.feed.classList.add("hidden");
    ui.logout.classList.add("hidden");
    ui.loginCard.classList.remove("hidden");
    ui.publicationSelect.replaceChildren();
    ui.comments.replaceChildren();
    ui.commentCount.textContent = "0";
    setConnection(false, "Desconectado");
    showNotice(message);
  }

  async function restoreSession() {
    const savedSession = readSessionStorage(SESSION_KEY);
    if (!savedSession) return;

    try {
      session = JSON.parse(savedSession);
      if (!session?.access_token || !session.user?.id || !session.user?.role) {
        throw new Error("La sesión guardada está incompleta.");
      }
    } catch (error) {
      session = null;
      removeSessionStorage(SESSION_KEY);
      showNotice(
        error instanceof Error
          ? error.message
          : "No se pudo restaurar la sesión guardada.",
        true,
      );
      return;
    }

    showSession();
    try {
      await loadPublications();
    } catch (error) {
      reportError(error);
    }
    if (session) void connectSocket();
  }

  const defaultApiBase =
    window.location.origin === "null"
      ? "http://localhost:3000"
      : window.location.origin;
  const configuredApiBase =
    readSessionStorage(API_BASE_KEY) ||
    new URLSearchParams(window.location.search).get("api") ||
    defaultApiBase;
  ui.apiUrl.value = configuredApiBase;
  try {
    apiBase = normalizeApiBase(configuredApiBase);
  } catch (error) {
    apiBase = defaultApiBase;
    ui.apiUrl.value = defaultApiBase;
    showNotice(error.message, true);
  }

  ui.loginForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const button = ui.loginForm.querySelector('button[type="submit"]');
    button.disabled = true;
    showNotice("");
    try {
      apiBase = normalizeApiBase(ui.apiUrl.value || defaultApiBase);
      ui.apiUrl.value = apiBase;
      writeSessionStorage(API_BASE_KEY, apiBase);
      session = await request("/auth/login", {
        method: "POST",
        body: JSON.stringify({
          email: el("#email").value,
          password: el("#password").value,
        }),
      });
      writeSessionStorage(SESSION_KEY, JSON.stringify(session));
    } catch (error) {
      session = null;
      reportError(error);
      button.disabled = false;
      return;
    }

    button.disabled = false;
    try {
      el("#password").value = "";
      showSession();
      await loadPublications();
    } catch (error) {
      reportError(error);
    }
    void connectSocket();
  });

  ui.publicationSelect.addEventListener("change", () => {
    void selectPublication();
  });

  ui.publicationForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const button = ui.publicationForm.querySelector('button[type="submit"]');
    button.disabled = true;
    try {
      const publication = await request("/publications", {
        method: "POST",
        body: JSON.stringify({
          title: el("#post-title").value,
          content: el("#post-content").value,
        }),
      });
      await loadPublications(publication.id);
      ui.publicationForm.closest("details").open = false;
      showNotice("Publicación creada.");
    } catch (error) {
      reportError(error);
    } finally {
      button.disabled = false;
    }
  });

  ui.commentForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!publicationId) {
      showNotice("Crea o selecciona una publicación primero.", true);
      return;
    }
    const button = ui.commentForm.querySelector('button[type="submit"]');
    button.disabled = true;
    try {
      const comment = await request(`/publications/${publicationId}/comments`, {
        method: "POST",
        body: JSON.stringify({ content: ui.commentContent.value }),
      });
      upsertComment(comment);
      ui.commentContent.value = "";
      showNotice("Comentario publicado.");
    } catch (error) {
      reportError(error);
    } finally {
      button.disabled = false;
    }
  });

  ui.logout.addEventListener("click", () => {
    endSession("Sesión cerrada.");
  });

  void restoreSession();

  if (window.location.protocol === "file:") {
    setConnection(false, "Abre desde la API");
    showNotice(
      "Inicia NestJS y visita http://localhost:<PORT>/ws-demo/.",
      true,
    );
  }
})();
