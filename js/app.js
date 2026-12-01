(async function () {
  const page = document.body.dataset.page;
  const user = await MASAR_STORAGE.fetchCurrentUser();
  const isAuthPage = page === "login" || page === "register";

  if (!user && !isAuthPage) {
    window.location.replace("register.html");
    return;
  }
  if (user && isAuthPage) {
    window.location.replace("index.html");
    return;
  }

  MASAR_UI.renderNavbar(page, user);

  function sortRoutes(list, sortBy) {
    const copy = [...list];
    if (sortBy === "transfers") {
      return copy.sort((a, b) => a.transfers - b.transfers || a.durationMin - b.durationMin);
    }
    if (sortBy === "stepFree") {
      return copy.sort((a, b) => Number(b.stepFree) - Number(a.stepFree) || a.durationMin - b.durationMin);
    }
    return copy.sort((a, b) => (a.durationMin + a.delayMin) - (b.durationMin + b.delayMin));
  }

  function initAuthForms() {
    const errorBox = document.getElementById("auth-error");
    const showError = (msg) => {
      errorBox.textContent = msg;
      errorBox.style.display = "inline-flex";
    };

    async function submitAuth(endpoint, payload, fallbackError) {
      let res;
      try {
        res = await fetch(`${MASAR_STORAGE.API_BASE}${endpoint}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload)
        });
      } catch (error) {
        console.error(`${endpoint} request could not reach the server.`, error);
        showError("Cannot reach the account service. Start Apache in XAMPP and open this site through localhost.");
        return;
      }

      let data;
      try {
        data = await res.json();
      } catch (error) {
        console.error(`${endpoint} returned an invalid response.`, error);
        showError(`The account service returned an invalid response (HTTP ${res.status}). Check the PHP and database setup.`);
        return;
      }

      if (!res.ok) {
        showError(data.error || fallbackError);
        return;
      }
      window.location.replace("index.html");
    }

    const loginForm = document.getElementById("login-form");
    if (loginForm) {
      loginForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        await submitAuth("login.php", {
          email: document.getElementById("login-email").value,
          password: document.getElementById("login-password").value
        }, "Login failed.");
      });
    }

    const registerForm = document.getElementById("register-form");
    if (registerForm) {
      registerForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        await submitAuth("register.php", {
          full_name: document.getElementById("reg-name").value,
          email: document.getElementById("reg-email").value,
          password: document.getElementById("reg-password").value
        }, "Registration failed.");
      });
    }
  }

  function initPlanner() {
    const datalist = document.getElementById("stops-list");
    datalist.innerHTML = MASAR_DATA.stops.map((s) => `<option value="${s}">`).join("");

    const stepFreeToggle = document.getElementById("step-free-toggle");
    const sortSelect = document.getElementById("sort-select");
    stepFreeToggle.checked = MASAR_STORAGE.getStepFree();
    sortSelect.value = MASAR_STORAGE.getSort();

    const quickEl = document.getElementById("quick-trips");
    quickEl.innerHTML = MASAR_DATA.quickTrips
      .map(
        (t) => `
        <a class="card" style="text-decoration:none;color:inherit;"
           href="routes.html?from=${encodeURIComponent(t.origin)}&to=${encodeURIComponent(t.destination)}">
          <strong>${t.origin}</strong> → <strong>${t.destination}</strong>
          <div class="muted" style="font-size:0.88rem;margin-top:4px;">Tap to compare routes</div>
        </a>
      `
      )
      .join("");

    document.getElementById("trip-form").addEventListener("submit", (e) => {
      e.preventDefault();
      const from = document.getElementById("origin-input").value.trim();
      const to = document.getElementById("destination-input").value.trim();
      MASAR_STORAGE.setStepFree(stepFreeToggle.checked);
      MASAR_STORAGE.setSort(sortSelect.value);

      const params = new URLSearchParams({
        from,
        to,
        stepFree: String(stepFreeToggle.checked),
        sort: sortSelect.value
      });
      window.location.href = `routes.html?${params.toString()}`;
    });
  }

  async function initRoutes() {
    const params = new URLSearchParams(window.location.search);
    const from = params.get("from") || "";
    const to = params.get("to") || "";

    document.getElementById("trip-heading").textContent =
      from && to ? `${from} → ${to}` : "All Available Routes";
    document.getElementById("trip-subtitle").textContent =
      "Comparing travel time, transfers, delays, and step-free access.";

    const filterStepFree = document.getElementById("filter-step-free");
    const sortEl = document.getElementById("route-sort");

    filterStepFree.checked = params.has("stepFree")
      ? params.get("stepFree") === "true"
      : MASAR_STORAGE.getStepFree();
    sortEl.value = params.get("sort") || MASAR_STORAGE.getSort();

    async function render() {
      let matches = MASAR_DATA.routes.filter((r) => {
        const matchOrigin = !from || r.origin.toLowerCase().includes(from.toLowerCase());
        const matchDest = !to || r.destination.toLowerCase().includes(to.toLowerCase());
        const matchStep = !filterStepFree.checked || r.stepFree;
        return matchOrigin && matchDest && matchStep;
      });

      if (!matches.length && (from || to)) {
        matches = MASAR_DATA.routes.filter((r) => !filterStepFree.checked || r.stepFree);
      }

      const sorted = sortRoutes(matches, sortEl.value);
      const saved = await MASAR_STORAGE.getSavedTrips();
      const listEl = document.getElementById("routes-list");

      if (!sorted.length) {
        listEl.innerHTML = `<div class="card">No routes match your current filter.</div>`;
        return;
      }

      listEl.innerHTML = sorted
        .map((r) => {
          const isSaved = saved.some((s) => s.origin === r.origin && s.destination === r.destination);
          return MASAR_UI.renderRouteCard(r, isSaved);
        })
        .join("");

      listEl.querySelectorAll(".save-trip-btn").forEach((btn) => {
        btn.addEventListener("click", async () => {
          await MASAR_STORAGE.toggleSavedTrip({
            origin: btn.dataset.origin,
            destination: btn.dataset.destination
          });
          render();
        });
      });
    }

    filterStepFree.addEventListener("change", render);
    sortEl.addEventListener("change", render);
    render();
  }

  function initAlerts() {
    let activeMode = "all";
    const listEl = document.getElementById("alerts-list");

    function renderAlerts() {
      const items =
        activeMode === "all"
          ? MASAR_DATA.alerts
          : MASAR_DATA.alerts.filter((a) => a.mode === activeMode);

      listEl.innerHTML = items
        .map(
          (a) => `
          <article class="card">
            <div class="route-top">
              <div>${MASAR_UI.renderLineBadge(a.mode, a.code, a.shape)}</div>
              <span class="pill pill-warn">Active notice</span>
            </div>
            <h3 style="margin:10px 0 4px;">${a.title}</h3>
            <p class="muted" style="margin:0;">${a.detail}</p>
          </article>
        `
        )
        .join("");
    }

    document.querySelectorAll("#alert-filters .chip").forEach((chip) => {
      chip.addEventListener("click", () => {
        document.querySelectorAll("#alert-filters .chip").forEach((c) => c.classList.remove("active"));
        chip.classList.add("active");
        activeMode = chip.dataset.mode;
        renderAlerts();
      });
    });

    renderAlerts();
  }

  function initAccessibility() {
    const prefToggle = document.getElementById("pref-step-free");
    prefToggle.checked = MASAR_STORAGE.getStepFree();
    prefToggle.addEventListener("change", () => {
      MASAR_STORAGE.setStepFree(prefToggle.checked);
    });

    const stationsEl = document.getElementById("stations-list");
    stationsEl.innerHTML = MASAR_DATA.stations
      .map(
        (st) => `
        <article class="card">
          <strong>${st.name}</strong>
          <div class="route-meta">
            <span class="pill ${st.elevatorOk ? "pill-ok" : "pill-warn"}">
              Elevator: ${st.elevatorOk ? "Working" : "Out of service"}
            </span>
            <span class="pill ${st.rampOk ? "pill-ok" : "pill-warn"}">
              Ramp: ${st.rampOk ? "Available" : "Limited"}
            </span>
          </div>
          <p class="muted" style="margin:0;font-size:0.9rem;">${st.note}</p>
        </article>
      `
      )
      .join("");
  }

  async function initSaved() {
    const listEl = document.getElementById("saved-list");

    if (!user) {
      listEl.innerHTML = `
        <div class="card">
          <p class="muted" style="margin:0 0 10px;">Log in to view and save your personal commutes.</p>
          <a href="login.html" class="btn btn-primary btn-small">Log In</a>
        </div>
      `;
      return;
    }

    async function renderSaved() {
      const saved = await MASAR_STORAGE.getSavedTrips();
      if (!saved.length) {
        listEl.innerHTML = `
          <div class="card">
            <p class="muted" style="margin:0 0 10px;">No saved trips yet.</p>
            <a href="index.html" class="btn btn-primary btn-small">Plan a trip</a>
          </div>
        `;
        return;
      }

      listEl.innerHTML = saved
        .map(
          (t) => `
          <article class="card route-top">
            <div>
              <strong>${t.origin}</strong> → <strong>${t.destination}</strong>
            </div>
            <div style="display:flex;gap:8px;">
              <a class="btn btn-primary btn-small"
                 href="routes.html?from=${encodeURIComponent(t.origin)}&to=${encodeURIComponent(t.destination)}">
                View routes
              </a>
              <button type="button" class="btn btn-secondary btn-small remove-btn"
                      data-origin="${t.origin}" data-destination="${t.destination}">
                Remove
              </button>
            </div>
          </article>
        `
        )
        .join("");

      listEl.querySelectorAll(".remove-btn").forEach((btn) => {
        btn.addEventListener("click", async () => {
          await MASAR_STORAGE.toggleSavedTrip({
            origin: btn.dataset.origin,
            destination: btn.dataset.destination
          });
          renderSaved();
        });
      });
    }

    renderSaved();
  }

  if (page === "login" || page === "register") initAuthForms();
  if (page === "planner") initPlanner();
  if (page === "routes") initRoutes();
  if (page === "alerts") initAlerts();
  if (page === "accessibility") initAccessibility();
  if (page === "saved") initSaved();
})();