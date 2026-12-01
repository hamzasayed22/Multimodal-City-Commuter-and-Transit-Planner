(async function () {
  const page = document.body.dataset.page;
  const user = await MASAR_STORAGE.fetchCurrentUser();
  const isAuthPage = page === "login" || page === "register";

  if (!user && !isAuthPage) {
    window.location.replace("register.html");
    return;
  }
  if (user && isAuthPage) {
    window.location.replace("routes.html");
    return;
  }

  MASAR_UI.renderNavbar(page, user);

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
      window.location.replace("routes.html");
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
    const destinationInput = document.getElementById("destination-input");
    const placeStatus = document.getElementById("place-status");
    const map = MASAR_CAIRO_MAP;
    const placePicker = MASAR_PLACE_MAP.mount({
      onOriginSelected(origin) {
        document.getElementById("origin-status").textContent =
          `Starting point estimate (reported accuracy ±${Math.round(origin.accuracy)} m).`;
      }
    });
    map.getTransitStops("mixed").forEach((stop) => {
      const option = document.createElement("option");
      option.value = map.getTransitStopLabel(stop);
      datalist.appendChild(option);
    });
    destinationInput.addEventListener("change", () => {
      if (placePicker.getDestination()) return;
      const stop = map.findTransitStop(destinationInput.value, "mixed");
      if (stop) {
        placePicker.setDestination({
          name: stop.name,
          lat: stop.lat,
          lon: stop.lon
        });
      }
    });

    document.getElementById("trip-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const origin = placePicker && placePicker.getOrigin();
      const selectedPlace = placePicker && placePicker.getDestination();
      const to = map.findTransitStop(destinationInput.value, "mixed");
      const destination = selectedPlace || (to && { lat: to.lat, lon: to.lon });
      if (!origin) {
        document.getElementById("origin-status").textContent =
          "Set your starting point with the location button inside the map.";
        return;
      }
      if (origin.accuracy > 1000) {
        document.getElementById("origin-status").textContent =
          `GPS accuracy is too low (±${Math.round(origin.accuracy)} m) to calculate a reliable route. Enable precise device location and try again.`;
        return;
      }
      if (!destination) {
        placeStatus.textContent = "Click the map, choose a transit-stop suggestion, or search and select a place.";
        return;
      }
      const pairs = transitPairsForPoints(map, origin, destination);
      if (!Object.keys(pairs).length) {
        placeStatus.textContent = "No transit stops were found near both selected locations.";
        return;
      }
      window.location.href = transitRouteUrl(pairs);
    });
  }

  function transitPairsForPoints(map, origin, destination) {
    const pairs = {};
    ["metro", "mixed", "bus"].forEach((mode) => {
      const from = map.nearestTransitStop(origin.lat, origin.lon, mode);
      const to = map.nearestTransitStop(destination.lat, destination.lon, mode);
      if (from && to && from.distanceKm <= 20 && to.distanceKm <= 20) {
        pairs[mode] = {
          from: from.stop,
          to: to.stop,
          originWalkKm: from.distanceKm,
          destinationWalkKm: to.distanceKm
        };
      }
    });
    return pairs;
  }

  function transitRouteUrl(pairs) {
    const params = new URLSearchParams({ network: "cairo-transit" });
    Object.entries(pairs).forEach(([mode, pair]) => {
      params.set(`from${mode}Id`, pair.from.id);
      params.set(`to${mode}Id`, pair.to.id);
      params.set(`from${mode}WalkKm`, pair.originWalkKm.toFixed(3));
      params.set(`to${mode}WalkKm`, pair.destinationWalkKm.toFixed(3));
    });
    return `journey.html?${params.toString()}`;
  }

  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, (character) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      "\"": "&quot;",
      "'": "&#39;"
    })[character]);
  }

  function renderCairoMetroJourney(params) {
    const from = CAIRO_METRO_DATA.stations.find((station) => station.id === params.get("fromId"))
      || MASAR_CAIRO_MAP.findStation(params.get("from"));
    const to = CAIRO_METRO_DATA.stations.find((station) => station.id === params.get("toId"))
      || MASAR_CAIRO_MAP.findStation(params.get("to"));
    const listEl = document.getElementById("routes-list");

    document.getElementById("trip-heading").textContent =
      from && to ? `${from.name} → ${to.name}` : "Cairo Metro route";
    document.getElementById("trip-subtitle").textContent =
      from && to
        ? "Route calculated from the bundled Metro station graph. No GPS coordinates are included in the route link."
        : "Choose two stations covered by the bundled Metro snapshot.";

    const journey = from && to
      ? MASAR_CAIRO_MAP.planJourney(from.id, to.id, params.get("sort"))
      : null;
    if (!journey) {
      listEl.innerHTML = `
        <div class="card">
          <p>Choose two Cairo Metro stations covered by the offline snapshot to see a route.</p>
          <a href="routes.html" class="btn btn-primary btn-small">Open Routes</a>
        </div>`;
      return;
    }

    const stationNames = journey.stationIds.map((id) =>
      CAIRO_METRO_DATA.stations.find((station) => station.id === id).name
    );
    const segments = journey.segments.map((segment) => {
      const line = CAIRO_METRO_DATA.lines.find((item) => item.id === segment.lineId);
      const start = CAIRO_METRO_DATA.stations.find((station) => station.id === segment.fromId);
      const end = CAIRO_METRO_DATA.stations.find((station) => station.id === segment.toId);
      return `<li><strong>${escapeHtml(line.id)} — ${escapeHtml(line.name)}</strong>: board at ${escapeHtml(start.name)}, ride ${segment.stops} ${segment.stops === 1 ? "stop" : "stops"} to ${escapeHtml(end.name)}.</li>`;
    }).join("");

    listEl.innerHTML = `
      <article class="card">
        <div class="route-meta">
          <span class="pill">${journey.stationIds.length - 1} stops</span>
          <span class="pill">${journey.transfers} ${journey.transfers === 1 ? "transfer" : "transfers"}</span>
          <span class="pill">Approx. ${journey.distanceKm.toFixed(1)} km straight-line</span>
        </div>
        <ol class="legs-list">${segments || "<li>Already at the selected station.</li>"}</ol>
        <details class="metro-stop-details">
          <summary>Show stations in order</summary>
          <ol class="legs-list">${stationNames.map((name) => `<li>${escapeHtml(name)}</li>`).join("")}</ol>
        </details>
        <p class="map-data-note">Metro topology snapshot updated ${CAIRO_METRO_DATA.updatedAt}; geometry is schematic. Current operations, schedules, fares, and accessibility are not verified.</p>
        <a href="routes.html" class="btn btn-secondary btn-small">Back to Routes</a>
      </article>
    `;
  }

  function renderCairoTransitJourney(params) {
    const listEl = document.getElementById("routes-list");
    const modes = ["metro", "mixed", "bus"];
    const candidates = modes.map((mode) => {
      const legacyMode = params.get("mode");
      const fromId = params.get(`from${mode}Id`) ||
        (legacyMode === mode ? params.get("fromId") : null);
      const toId = params.get(`to${mode}Id`) ||
        (legacyMode === mode ? params.get("toId") : null);
      const from = MASAR_CAIRO_MAP.findTransitStop(fromId, mode);
      const to = MASAR_CAIRO_MAP.findTransitStop(toId, mode);
      return from && to ? {
        mode,
        from,
        to,
        originWalkKm: Number(params.get(`from${mode}WalkKm`) || 0),
        destinationWalkKm: Number(params.get(`to${mode}WalkKm`) || 0)
      } : null;
    }).filter(Boolean);

    document.getElementById("trip-heading").textContent = "Your transit route options";
    document.getElementById("trip-subtitle").textContent =
      "Fastest estimated and fewest-transfer options are compared across Metro, bus, and combined networks. GPS coordinates are not included in this link.";
    if (!candidates.length) {
      listEl.innerHTML = `
        <div class="card">
          <p>No matching transit stops were found for this trip. Return to Routes and choose your destination again.</p>
          <a href="routes.html" class="btn btn-primary btn-small">Open Routes</a>
        </div>`;
      return;
    }

    const options = [];
    candidates.forEach((candidate) => {
      ["fastest", "transfers"].forEach((objective) => {
        const journey = MASAR_CAIRO_MAP.planTransitJourney(
          candidate.from.id,
          candidate.to.id,
          candidate.mode,
          objective
        );
        if (journey) options.push({ ...candidate, objective, journey });
      });
    });

    const totalEstimatedMinutes = (option) =>
      option.journey.estimatedMinutes +
      (option.originWalkKm + option.destinationWalkKm) / 4.5 * 60;

    function chooseOption(objective) {
      const matching = options.filter((option) => option.objective === objective);
      matching.sort((a, b) => objective === "fastest"
        ? totalEstimatedMinutes(a) - totalEstimatedMinutes(b) ||
          a.journey.transfers - b.journey.transfers
        : a.journey.transfers - b.journey.transfers ||
          totalEstimatedMinutes(a) - totalEstimatedMinutes(b));
      return matching[0] || null;
    }

    const fastest = chooseOption("fastest");
    const fewestTransfers = chooseOption("transfers");
    if (!fastest && !fewestTransfers) {
      listEl.innerHTML = `
        <div class="card">
          <p>No public-transport route was found in the bundled network between the nearest stops. This does not confirm current service. Try a nearby place or transit stop.</p>
          <a href="routes.html" class="btn btn-primary btn-small">Open Routes</a>
        </div>`;
      return;
    }

    function renderOption(option, heading) {
      if (!option) {
        return `<article class="card"><h2>${heading}</h2><p>No route was found for this preference.</p></article>`;
      }

      const rideModes = new Set(option.journey.legs
        .filter((leg) => leg.kind === "ride")
        .map((leg) => leg.mode));
      const modeLabel = rideModes.has("metro") && rideModes.has("bus")
        ? "Metro + buses"
        : rideModes.has("metro") ? "Metro only" : "Bus only";
      const modeIcons = [...rideModes].map((mode) =>
        `<img class="route-mode-icon" src="assets/${mode === "metro" ? "metro.svg" : "bus.svg"}" alt="${mode === "metro" ? "Metro train" : "Bus"}" />`
      ).join("");
      const legs = option.journey.legs.map((leg) => {
        const start = MASAR_CAIRO_MAP.getTransitStop(leg.fromId);
        const end = MASAR_CAIRO_MAP.getTransitStop(leg.toId);
        if (leg.kind === "walk") {
          if (leg.distanceKm <= 0.025) return "";
          return `<li><strong>Walk</strong> approximately ${leg.distanceKm.toFixed(2)} km from ${escapeHtml(start.name)} to ${escapeHtml(end.name)}. Pedestrian paths are not verified.</li>`;
        }

        const route = leg.mode === "metro"
          ? MASAR_CAIRO_MAP.lineById.get(leg.routeId)
          : CAIRO_BUS_DATA.routes.find((item) => item.id === leg.routeId);
        const routeLabel = leg.mode === "metro"
          ? `${route.id} — ${route.name}`
          : `${route.name} (${route.agency})`;
        return `<li><strong>${escapeHtml(routeLabel)}</strong>: board at ${escapeHtml(start.name)}, ride ${leg.stops} ${leg.stops === 1 ? "stop" : "stops"} to ${escapeHtml(end.name)}.</li>`;
      }).join("");
      const stopNames = option.journey.stopIds.map((id) => {
        const stop = MASAR_CAIRO_MAP.getTransitStop(id);
        return `<li>${escapeHtml(stop ? stop.name : id)}</li>`;
      }).join("");
      const walkingPill = option.journey.walkingKm > 0.025
        ? `<span class="pill">Approx. ${option.journey.walkingKm.toFixed(2)} km walking connections</span>`
        : "";
      const accessKm = option.originWalkKm;
      const egressKm = option.destinationWalkKm;
      const endpointWalkKm = accessKm + egressKm;
      const estimatedMinutes = totalEstimatedMinutes(option);
      const notices = [];
      if (rideModes.has("metro")) {
        notices.push(`Metro snapshot updated ${CAIRO_METRO_DATA.updatedAt}; its line sequence and geometry are schematic.`);
      }
      if (rideModes.has("bus")) {
        notices.push(`Bus/minibus/paratransit feed is from ${CAIRO_BUS_DATA.feedStartDate.slice(0, 4)}; routes and schedules may no longer operate.`);
      }

      return `
        <article class="card">
          <div class="route-top">
            <div>
              <h2>${heading}</h2>
              <p class="route-mode-label"><span class="route-mode-icons">${modeIcons}</span><strong>${modeLabel}</strong> · Your current location → destination</p>
            </div>
            <div class="route-duration">≈ ${Math.round(estimatedMinutes)} min</div>
          </div>
          <div class="route-meta">
            <span class="pill">${option.journey.stopCount} ${option.journey.stopCount === 1 ? "stop" : "stops"}</span>
            <span class="pill">${option.journey.transfers} ${option.journey.transfers === 1 ? "transfer" : "transfers"}</span>
            ${walkingPill}
            ${endpointWalkKm > 0.025 ? `<span class="pill">Approx. ${endpointWalkKm.toFixed(2)} km to/from transit stops</span>` : ""}
            <span class="pill">≈ ${option.journey.transitDistanceKm.toFixed(1)} km straight-line</span>
          </div>
          <ol class="legs-list">
            ${accessKm > 0.025 ? `<li><strong>Walk</strong> approximately ${accessKm.toFixed(2)} km from your pinned current location to ${escapeHtml(option.from.name)}.</li>` : ""}
            ${legs}
            ${egressKm > 0.025 ? `<li><strong>Walk</strong> approximately ${egressKm.toFixed(2)} km from ${escapeHtml(option.to.name)} to your pinned destination.</li>` : ""}
          </ol>
          <details class="metro-stop-details">
            <summary>Show stops in order</summary>
            <ol class="legs-list">${stopNames}</ol>
          </details>
          <div class="route-warning"><p>${escapeHtml(notices.join(" "))} Time is a rough estimate using average speeds and transfer penalties, not live schedules or traffic. Walking distances are straight-line approximations. Exact GPS coordinates are not in this route link.</p></div>
        </article>`;
    }

    listEl.innerHTML = [
      renderOption(fastest, "Fastest estimated route"),
      renderOption(fewestTransfers, "Fewest transfers")
    ].join("");
  }

  function initJourney() {
    const params = new URLSearchParams(window.location.search);
    if (params.get("network") === "cairo-transit") {
      renderCairoTransitJourney(params);
      return;
    }
    if (params.get("network") === "cairo-metro" || (params.has("from") && params.has("to"))) {
      renderCairoMetroJourney(params);
      return;
    }
    document.getElementById("trip-heading").textContent = "Cairo transit routes";
    document.getElementById("trip-subtitle").textContent =
      "Route information is available for stops in the bundled Cairo transit snapshots.";
    document.getElementById("routes-list").innerHTML = `
      <div class="card">
        <p>Choose your destination and travel mode to see available routes.</p>
        <a href="routes.html" class="btn btn-primary btn-small">Open Routes</a>
      </div>`;
  }

  function initMetroMap() {
    const date = document.getElementById("metro-data-date");
    if (date) date.textContent = CAIRO_METRO_DATA.updatedAt;
    MASAR_CAIRO_MAP.mount();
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
            <a href="routes.html" class="btn btn-primary btn-small">Plan a trip</a>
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
                 href="journey.html?from=${encodeURIComponent(t.origin)}&to=${encodeURIComponent(t.destination)}">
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
  if (page === "routes") initPlanner();
  if (page === "metro-map") initMetroMap();
  if (page === "journey") initJourney();
  if (page === "saved") initSaved();
})();