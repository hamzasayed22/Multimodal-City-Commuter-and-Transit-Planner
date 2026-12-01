const MASAR_UI = {
  modeIcon(mode) {
    const map = {
      metro: "assets/metro.svg",
      bus: "assets/bus.svg",
      shuttle: "assets/shuttle.svg"
    };
    return map[mode] || "assets/bus.svg";
  },

  renderNavbar(activePage, user) {
    const mount = document.getElementById("navbar");
    if (!mount) return;

    const navigation = user
      ? `<a href="index.html" class="nav-link ${activePage === "planner" ? "active" : ""}">Planner</a>
         <a href="routes.html" class="nav-link ${activePage === "routes" ? "active" : ""}">Routes</a>
         <a href="metro-map.html" class="nav-link ${activePage === "metro-map" ? "active" : ""}">Metro Map</a>
         <a href="alerts.html" class="nav-link ${activePage === "alerts" ? "active" : ""}">Alerts (${MASAR_DATA.alerts.length})</a>
         <a href="accessibility.html" class="nav-link ${activePage === "accessibility" ? "active" : ""}">Step-Free</a>
         <a href="saved.html" class="nav-link ${activePage === "saved" ? "active" : ""}">Saved</a>
         <span class="nav-link" style="font-weight:700;">Hi, ${user.name.split(" ")[0]}</span>
         <button type="button" id="logout-btn" class="btn btn-secondary btn-small">Log out</button>`
      : "";

    mount.innerHTML = `
      <header class="topbar">
        <div class="topbar-inner">
          <a href="${user ? "index.html" : "register.html"}" class="brand">MASAR</a>
          <nav class="nav-links" aria-label="Primary navigation">${navigation}</nav>
        </div>
      </header>
    `;

    const logoutBtn = document.getElementById("logout-btn");
    if (logoutBtn) {
      logoutBtn.addEventListener("click", () => MASAR_STORAGE.logout());
    }
  },

  renderLineBadge(mode, code, shape) {
    return `
      <span class="line-badge shape-${shape}">
        <img src="${this.modeIcon(mode)}" alt="${mode}" class="inline-icon" />
        <span>${code}</span>
      </span>
    `;
  },

  renderRouteCard(route, isSaved) {
    const badges = route.legs
      .map((leg) => this.renderLineBadge(leg.mode, leg.code, leg.shape))
      .join(" ");

    const stepFreeBadge = route.stepFree
      ? `<span class="pill pill-ok"><img src="assets/wheelchair.svg" alt="" class="inline-icon" /> Step-free</span>`
      : `<span class="pill pill-warn">Steps involved</span>`;

    const delayBadge =
      route.delayMin > 0
        ? `<span class="pill pill-warn">+${route.delayMin} min delay</span>`
        : `<span class="pill pill-ok">On time</span>`;

    return `
      <article class="card">
        <div class="route-top">
          <div>${badges}</div>
          <div class="route-duration">${route.durationMin + route.delayMin} min</div>
        </div>

        <div class="route-meta">
          <span class="pill">${route.transfers} ${route.transfers === 1 ? "transfer" : "transfers"}</span>
          ${stepFreeBadge}
          ${delayBadge}
        </div>

        <ol class="legs-list">
          ${route.legs.map((leg) => `<li>${leg.text}</li>`).join("")}
        </ol>

        <div class="route-actions">
          <button
            type="button"
            class="btn btn-secondary btn-small save-trip-btn"
            data-origin="${route.origin}"
            data-destination="${route.destination}"
          >
            ${isSaved ? "Saved ✓" : "Save trip"}
          </button>
        </div>
      </article>
    `;
  }
};