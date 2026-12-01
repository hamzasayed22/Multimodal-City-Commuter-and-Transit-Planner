const MASAR_UI = {
  renderNavbar(activePage, user) {
    const mount = document.getElementById("navbar");
    if (!mount) return;

    const navigation = user
      ? `<a href="routes.html" class="nav-link ${activePage === "routes" || activePage === "journey" ? "active" : ""}">Routes</a>
         <a href="metro-map.html" class="nav-link ${activePage === "metro-map" ? "active" : ""}">Metro Map</a>
         <a href="saved.html" class="nav-link ${activePage === "saved" ? "active" : ""}">Saved</a>
         <span class="nav-link" style="font-weight:700;">Hi, ${user.name.split(" ")[0]}</span>
         <button type="button" id="logout-btn" class="btn btn-secondary btn-small">Log out</button>`
      : "";

    mount.innerHTML = `
      <header class="topbar">
        <div class="topbar-inner">
          <a href="${user ? "routes.html" : "register.html"}" class="brand">MASAR</a>
          <nav class="nav-links" aria-label="Primary navigation">${navigation}</nav>
        </div>
      </header>
    `;

    const logoutBtn = document.getElementById("logout-btn");
    if (logoutBtn) {
      logoutBtn.addEventListener("click", () => MASAR_STORAGE.logout());
    }
  }
};