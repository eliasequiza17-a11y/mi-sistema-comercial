
(() => {
  const client = window.supabaseClient;

  const LOCAL_DIRTY_KEY = "miSistemaComercial_cloud_dirty";
  const LOCAL_OWNER_KEY = "miSistemaComercial_cloud_owner";

  let currentUser = null;
  let syncTimer = null;
  let syncRunning = false;
  let syncRequested = false;
  let applyingRemote = false;

  const appShell = document.querySelector(".app-shell");

  // Pantalla de inicio de sesión
  const authScreen = document.createElement("div");
  authScreen.id = "authScreen";
  authScreen.className = "auth-screen";
  authScreen.innerHTML = `
    <div class="auth-card">
      <div class="auth-brand">
        <div class="auth-mark">MC</div>
        <div>
          <strong>Mi sistema</strong>
          <span>Gestión comercial</span>
        </div>
      </div>

      <p class="auth-eyebrow">ACCESO PERSONAL</p>
      <h1>Bienvenido</h1>
      <p class="auth-description">
        Iniciá sesión para acceder a tus contactos y seguimientos.
      </p>

      <form id="loginForm">
        <label for="loginEmail">Correo electrónico</label>
        <input
          id="loginEmail"
          type="email"
          name="email"
          autocomplete="username"
          placeholder="Tu correo electrónico"
          required
        >

        <label for="loginPassword">Contraseña</label>
        <input
          id="loginPassword"
          type="password"
          name="password"
          autocomplete="current-password"
          placeholder="Tu contraseña"
          required
        >

        <p id="loginMessage" class="auth-message"></p>

        <button type="submit" id="loginButton" class="auth-submit">
          Iniciar sesión
        </button>
      </form>

      <p class="auth-footer">
        Tus datos se sincronizan de forma privada con tu cuenta.
      </p>
    </div>
  `;

  document.body.prepend(authScreen);

  // Ocultamos la aplicación hasta comprobar el acceso.
  appShell.style.display = "none";

  const loginForm = authScreen.querySelector("#loginForm");
  const loginMessage = authScreen.querySelector("#loginMessage");
  const loginButton = authScreen.querySelector("#loginButton");

  function showLogin(message = "") {
    appShell.style.display = "none";
    authScreen.style.display = "grid";
    loginMessage.textContent = message;
    loginButton.disabled = false;
    loginButton.textContent = "Iniciar sesión";
  }

  function showApp() {
    authScreen.style.display = "none";
    appShell.style.display = "";

    renderHome();

    if (typeof setFollowupNav === "function") {
      setFollowupNav("navContacts");
    }
  }

  // Estado de sincronización en el menú lateral.
  function setupCloudStatus() {
    const area = document.querySelector(".sidebar-bottom");
    if (!area) return;

    area.innerHTML = `
      <span id="cloudStatusDot" class="cloud-status-dot"></span>
      <span id="cloudStatusText">Conectando...</span>
      <button type="button" id="logoutButton">Salir</button>
    `;

    document.getElementById("logoutButton").onclick = async () => {
      if (!confirm("¿Querés cerrar sesión?")) return;

      const { error } = await client.auth.signOut();

      if (error) {
        setCloudStatus("No se pudo cerrar sesión", "error");
        return;
      }

      currentUser = null;
      showLogin();
    };
  }

  function setCloudStatus(message, state = "ok") {
    const text = document.getElementById("cloudStatusText");
    const dot = document.getElementById("cloudStatusDot");

    if (text) text.textContent = message;

    if (dot) {
      dot.className = "cloud-status-dot " + state;
    }
  }

  function normalizeCloudData(data) {
    if (
      !data ||
      typeof data !== "object" ||
      !Array.isArray(data.sources) ||
      !Array.isArray(data.contacts)
    ) {
      throw new Error("Los datos guardados en la nube no tienen un formato válido.");
    }

    return {
      ...data,
      sources: data.sources,
      contacts: data.contacts,
      statuses: Array.isArray(data.statuses) ? data.statuses : [...DEFAULT_STATUSES],
      actions: Array.isArray(data.actions) ? data.actions : [...DEFAULT_ACTIONS],
      tasks: Array.isArray(data.tasks) ? data.tasks : [],
      activityTypes: Array.isArray(data.activityTypes)
        ? data.activityTypes
        : ["Llamada", "WhatsApp", "Visita", "Demostración", "Otro"]
    };
  }

  function applyCloudData(data) {
    applyingRemote = true;

    try {
      db = normalizeCloudData(data);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
      localStorage.removeItem(LOCAL_DIRTY_KEY);
    } finally {
      applyingRemote = false;
    }
  }

  async function pushCloudData() {
    if (!currentUser) return;

    if (syncRunning) {
      syncRequested = true;
      return;
    }

    syncRunning = true;

    try {
      do {
        syncRequested = false;

        const snapshot = JSON.stringify(db);

        const { error } = await client
          .from("user_app_data")
          .upsert(
            {
              user_id: currentUser.id,
              data: JSON.parse(snapshot),
              updated_at: new Date().toISOString()
            },
            { onConflict: "user_id" }
          );

        if (error) throw error;

        // Si hubo cambios durante el envío, volvemos a sincronizar.
        if (JSON.stringify(db) === snapshot) {
          localStorage.removeItem(LOCAL_DIRTY_KEY);
          setCloudStatus("Sincronizado con la nube", "ok");
        } else {
          localStorage.setItem(LOCAL_DIRTY_KEY, "true");
          syncRequested = true;
        }
      } while (syncRequested);

    } catch (error) {
      console.error("Error al sincronizar:", error);
      localStorage.setItem(LOCAL_DIRTY_KEY, "true");
      setCloudStatus("Pendiente de sincronización", "error");

    } finally {
      syncRunning = false;

      if (syncRequested) {
        setTimeout(pushCloudData, 700);
      }
    }
  }

  function scheduleCloudSync() {
    if (!currentUser) return;

    localStorage.setItem(LOCAL_DIRTY_KEY, "true");
    setCloudStatus("Guardando en la nube...", "pending");

    clearTimeout(syncTimer);

    syncTimer = setTimeout(() => {
      pushCloudData();
    }, 1000);
  }

  // Envolvemos el guardado existente sin quitar sus funciones.
  const saveDBBeforeCloudSync = saveDB;

  saveDB = function () {
    saveDBBeforeCloudSync();

    if (!applyingRemote && currentUser) {
      scheduleCloudSync();
    }
  };

  // Carga inicial de los datos de la cuenta.
  async function loadUserData(user) {
    currentUser = user;

    setCloudStatus("Cargando datos...", "pending");

    const previousOwner = localStorage.getItem(LOCAL_OWNER_KEY);
    const sameOwner = !previousOwner || previousOwner === user.id;

    try {
      const { data: cloudData, error } = await client
        .from("user_app_data")
        .select("data, updated_at")
        .eq("user_id", user.id)
        .maybeSingle();

      if (error) throw error;

      if (cloudData) {
        const hasLocalChanges =
          sameOwner &&
          localStorage.getItem(LOCAL_DIRTY_KEY) === "true";

        if (hasLocalChanges) {
          // Conservamos los cambios locales pendientes.
          await pushCloudData();
        } else {
          // La nube es la versión principal.
          applyCloudData(cloudData.data);
          setCloudStatus("Datos descargados de la nube", "ok");
        }

      } else {
        // Primera sincronización: subimos los datos existentes.
        if (!sameOwner) {
          db = seedDB();
          db.tasks = [];
          db.activityTypes = [
            "Llamada", "WhatsApp", "Visita", "Demostración", "Otro"
          ];

          localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
          localStorage.removeItem(LOCAL_DIRTY_KEY);
        }

        await pushCloudData();
      }

      localStorage.setItem(LOCAL_OWNER_KEY, user.id);
      showApp();

    } catch (error) {
      console.error("No se pudo cargar la nube:", error);

      // Si este navegador pertenecía a otra cuenta, no mostramos sus datos.
      if (!sameOwner) {
        db = seedDB();
        db.tasks = [];
        db.activityTypes = [
          "Llamada", "WhatsApp", "Visita", "Demostración", "Otro"
        ];
        localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
        localStorage.removeItem(LOCAL_DIRTY_KEY);
      }

      localStorage.setItem(LOCAL_OWNER_KEY, user.id);

      setCloudStatus("Sin conexión: guardado local", "pending");
      showApp();
    }
  }

  // Inicio de sesión.
  loginForm.onsubmit = async (event) => {
    event.preventDefault();

    loginButton.disabled = true;
    loginButton.textContent = "Ingresando...";
    loginMessage.textContent = "";

    const form = new FormData(loginForm);
    const email = form.get("email").trim();
    const password = form.get("password");

    const { data, error } = await client.auth.signInWithPassword({
      email,
      password
    });

    if (error) {
      loginMessage.textContent =
        "No se pudo iniciar sesión. Revisá tu correo y contraseña.";
      loginButton.disabled = false;
      loginButton.textContent = "Iniciar sesión";
      return;
    }

    await loadUserData(data.user);
  };

  // Inicio de la aplicación.
  async function initialize() {
    setupCloudStatus();

    if (!client) {
      showLogin("No se pudo conectar con Supabase. Revisá supabase.js.");
      return;
    }

    const { data, error } = await client.auth.getSession();

    if (error) {
      showLogin("No se pudo comprobar la sesión. Intentá nuevamente.");
      return;
    }

    if (data.session) {
      await loadUserData(data.session.user);
    } else {
      showLogin();
    }

    client.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") {
        currentUser = null;
        showLogin();
      }
    });
  }

window.addEventListener("online", () => {
  if (
    currentUser &&
    localStorage.getItem(LOCAL_DIRTY_KEY) === "true"
  ) {
    setCloudStatus("Conexión recuperada. Sincronizando...", "pending");
    pushCloudData();
  }
});

  initialize();
})();
