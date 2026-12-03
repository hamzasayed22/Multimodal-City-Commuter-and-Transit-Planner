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
    const destinationInput = document.getElementById("destination-input");
    const placeStatus = document.getElementById("place-status");
    const map = MASAR_CAIRO_MAP;
    const placePicker = MASAR_PLACE_MAP.mount({
      onOriginSelected(origin) {
        document.getElementById("origin-status").textContent = origin.source === "gps"
          ? `Current location pinned (GPS accuracy ±${Math.round(origin.accuracy)} m).`
          : `Starting point selected: ${origin.name}.`;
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
          "Choose a starting point or select Use my location.";
        return;
      }
      if (origin.accuracy > 1000) {
        document.getElementById("origin-status").textContent =
          `GPS accuracy is too low (±${Math.round(origin.accuracy)} m) to calculate a reliable route. Enable precise device location and try again.`;
        return;
      }
      if (!destination) {
        placeStatus.textContent = "Click the map, enter a transit stop name, or search and select a place.";
        return;
      }
      if (!selectedPlace && to && placePicker) {
        placePicker.setDestination({ name: to.name, lat: to.lat, lon: to.lon });
      }
      const pairs = transitPairsForPoints(map, origin, destination);
      if (!Object.keys(pairs).length) {
        placeStatus.textContent = "No transit stops were found within 2.5 km of both selected locations.";
        return;
      }
      window.location.href = transitRouteUrl(
        pairs,
        origin.source === "gps" ? "Current location" : origin.name,
        selectedPlace ? selectedPlace.name : to.name
      );
    });
  }

  function transitPairsForPoints(map, origin, destination) {
    const pairs = {};
    function accessOptions(point, mode) {
      const sourceModes = mode === "mixed" ? ["metro", "bus"] : [mode];
      const uniqueStops = new Map();
      sourceModes.forEach((sourceMode) => {
        map.nearestTransitStops(point.lat, point.lon, sourceMode).forEach((option) => {
          const current = uniqueStops.get(option.stop.id);
          if (!current || option.distanceKm < current.distanceKm) {
            uniqueStops.set(option.stop.id, option);
          }
        });
      });
      return [...uniqueStops.values()].sort((a, b) => a.distanceKm - b.distanceKm);
    }

    ["metro", "mixed", "bus"].forEach((mode) => {
      const fromOptions = accessOptions(origin, mode);
      const toOptions = accessOptions(destination, mode);
      if (fromOptions.length && toOptions.length) {
        pairs[mode] = {
          fromOptions,
          toOptions
        };
      }
    });
    return pairs;
  }

  function transitRouteUrl(pairs, originName, destinationName) {
    const params = new URLSearchParams({ network: "cairo-transit", originName, destinationName });
    Object.entries(pairs).forEach(([mode, pair]) => {
      const from = pair.fromOptions[0];
      const to = pair.toOptions[0];
      const encodeOptions = (options) => JSON.stringify(options.map(({ stop, distanceKm }) => ({
        id: stop.id,
        walkingKm: Number(distanceKm.toFixed(3))
      })));
      params.set(`from${mode}Id`, from.stop.id);
      params.set(`to${mode}Id`, to.stop.id);
      params.set(`from${mode}WalkKm`, from.distanceKm.toFixed(3));
      params.set(`to${mode}WalkKm`, to.distanceKm.toFixed(3));
      params.set(`from${mode}Options`, encodeOptions(pair.fromOptions));
      params.set(`to${mode}Options`, encodeOptions(pair.toOptions));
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
      from && to ? `${from.name} to ${to.name} · Cairo Metro` : "Choose your starting and preferred stations.";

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
      return `<li><strong>${escapeHtml(MASAR_CAIRO_MAP.getLineLabel(line))}</strong>: board at ${escapeHtml(start.name)}, ride ${segment.stops} ${segment.stops === 1 ? "stop" : "stops"} to ${escapeHtml(end.name)}.</li>`;
    }).join("");

    listEl.innerHTML = `
      <article class="card">
        <div class="route-meta">
          <span class="pill">${journey.stationIds.length - 1} stops</span>
          <span class="pill">${journey.transfers} ${journey.transfers === 1 ? "transfer" : "transfers"}</span>
        </div>
        <ol class="legs-list">${segments || "<li>Already at the selected station.</li>"}</ol>
        <details class="metro-stop-details">
          <summary>Show stations in order</summary>
          <ol class="legs-list">${stationNames.map((name) => `<li>${escapeHtml(name)}</li>`).join("")}</ol>
        </details>
        <a href="routes.html" class="btn btn-secondary btn-small">Back to Routes</a>
      </article>
    `;
  }

  function renderCairoTransitJourney(params) {
    const listEl = document.getElementById("routes-list");
    const originName = params.get("originName") || "Current location";
    const destinationName = params.get("destinationName") || "your destination";

    function readAccessOptions(mode, endpoint, legacyId, legacyWalkingKm) {
      const encoded = params.get(`${endpoint}${mode}Options`);
      let rawOptions;
      if (encoded) {
        try {
          rawOptions = JSON.parse(encoded);
        } catch (error) {
          console.error(`Could not parse ${endpoint} transit options.`, error);
          return [];
        }
        if (!Array.isArray(rawOptions)) {
          console.error(`${endpoint} transit options must be an array.`);
          return [];
        }
      } else {
        rawOptions = [{
          id: params.get(legacyId),
          walkingKm: Number(params.get(legacyWalkingKm) || 0)
        }];
      }

      return rawOptions.map((option) => {
        const stop = MASAR_CAIRO_MAP.getTransitStop(option && option.id);
        const walkingKm = Number(option && option.walkingKm);
        const allowedMode = stop && (mode === "mixed" || stop.mode === mode);
        return allowedMode && Number.isFinite(walkingKm) && walkingKm >= 0
          ? { id: stop.id, walkingKm }
          : null;
      }).filter(Boolean);
    }

    const modes = ["metro", "mixed", "bus"];
    const candidates = modes.map((mode) => {
      const legacyMode = params.get("mode");
      const fromOptions = readAccessOptions(
        mode,
        "from",
        legacyMode === mode ? "fromId" : `from${mode}Id`,
        legacyMode === mode ? "fromWalkKm" : `from${mode}WalkKm`
      );
      const toOptions = readAccessOptions(
        mode,
        "to",
        legacyMode === mode ? "toId" : `to${mode}Id`,
        legacyMode === mode ? "toWalkKm" : `to${mode}WalkKm`
      );
      return fromOptions.length && toOptions.length ? {
        mode,
        fromOptions,
        toOptions
      } : null;
    }).filter(Boolean);

    document.getElementById("trip-heading").textContent = "Your transit route options";
    document.getElementById("trip-subtitle").textContent =
      `${originName} → ${destinationName}`;
    if (!candidates.length) {
      listEl.innerHTML = `
        <div class="card">
          <p>No matching transit stops were found near both locations. Return to Routes and choose another destination.</p>
          <a href="routes.html" class="btn btn-primary btn-small">Open Routes</a>
        </div>`;
      return;
    }

    const options = [];
    candidates.forEach((candidate) => {
      ["fastest", "transfers"].forEach((objective) => {
        const journey = MASAR_CAIRO_MAP.planTransitJourney(
          candidate.fromOptions,
          candidate.toOptions,
          candidate.mode,
          objective
        );
        if (!journey) return;
        options.push({
          ...candidate,
          from: MASAR_CAIRO_MAP.getTransitStop(journey.startStopId),
          to: MASAR_CAIRO_MAP.getTransitStop(journey.endStopId),
          objective,
          journey
        });
      });
    });

    const totalEstimatedMinutes = (option) => option.journey.estimatedMinutes;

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
          <p>No public-transport route was found in the bundled network between nearby stops. This does not confirm current service. Try a nearby place or transit stop.</p>
          <a href="routes.html" class="btn btn-primary btn-small">Open Routes</a>
        </div>`;
      return;
    }

    function rideModeKey(option) {
      const modesUsed = new Set(option.journey.legs
        .filter((leg) => leg.kind === "ride")
        .map((leg) => leg.mode));
      return modesUsed.has("metro") && modesUsed.has("bus")
        ? "metro+bus"
        : modesUsed.has("metro") ? "metro" : "bus";
    }

    const fastestByMode = new Map();
    options.filter((option) => option.objective === "fastest").forEach((option) => {
      const key = rideModeKey(option);
      const existing = fastestByMode.get(key);
      if (!existing || totalEstimatedMinutes(option) < totalEstimatedMinutes(existing)) {
        fastestByMode.set(key, option);
      }
    });

    function routeModeAdvice(option) {
      const currentMode = rideModeKey(option);
      const alternative = [...fastestByMode.entries()]
        .filter(([mode]) => mode !== currentMode)
        .map(([, candidate]) => candidate)
        .sort((a, b) => totalEstimatedMinutes(a) - totalEstimatedMinutes(b))[0];
      if (!alternative) return "";

      const difference = Math.round(totalEstimatedMinutes(alternative) - totalEstimatedMinutes(option));
      if (difference < 2) return "";
      const alternativeMode = rideModeKey(alternative);
      if (currentMode === "metro" && alternativeMode.includes("bus")) {
        return `Skip buses: Metro-only is about ${difference} min faster than the quickest option using a bus.`;
      }
      if (currentMode === "bus" && alternativeMode.includes("metro")) {
        return `Skip the Metro: buses-only is about ${difference} min faster than the quickest option using Metro.`;
      }
      if (currentMode === "metro+bus") {
        return `Combining Metro and buses is about ${difference} min faster than the quickest single-mode option.`;
      }
      return "";
    }

    function routeIdentity(option) {
      const ridePath = option.journey.legs
        .filter((leg) => leg.kind === "ride")
        .map((leg) => `${leg.mode}:${leg.routeId}:${leg.fromId}>${leg.toId}`)
        .join("|");
      return `${option.from.id}|${ridePath}|${option.to.id}`;
    }

    const sameFastestAndFewest = fastest && fewestTransfers &&
      routeIdentity(fastest) === routeIdentity(fewestTransfers);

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
      const walkingTime = (distanceKm) => {
        const minutes = Math.max(1, Math.round((distanceKm / 4.5) * 60));
        return `${minutes} ${minutes === 1 ? "minute" : "minutes"}`;
      };
      const accessInstruction = option.journey.originWalkingKm > 0
        ? `<li>Walk about ${walkingTime(option.journey.originWalkingKm)} from <strong>${escapeHtml(originName)}</strong> to <strong>${escapeHtml(option.from.name)}</strong>.</li>`
        : "";
      let previousRide = null;
      const legs = option.journey.legs.map((leg) => {
        if (leg.kind === "walk") {
          const start = MASAR_CAIRO_MAP.getTransitStop(leg.fromId);
          const end = MASAR_CAIRO_MAP.getTransitStop(leg.toId);
          return `<li>Walk about ${walkingTime(leg.distanceKm)} from <strong>${escapeHtml(start.name)}</strong> to <strong>${escapeHtml(end.name)}</strong>.</li>`;
        }

        const start = MASAR_CAIRO_MAP.getTransitStop(leg.fromId);
        const end = MASAR_CAIRO_MAP.getTransitStop(leg.toId);
        const route = leg.mode === "metro"
          ? MASAR_CAIRO_MAP.lineById.get(leg.routeId)
          : CAIRO_BUS_DATA.routes.find((item) => item.id === leg.routeId);
        const routeLabel = leg.mode === "metro"
          ? `${route.id} — ${route.name}`
          : `${route.name}${route.longName ? ` — ${route.longName}` : ""} (${route.agency})`;
        const transfer = previousRide &&
          (previousRide.mode !== leg.mode || previousRide.routeId !== leg.routeId)
          ? `<li class="metro-transfer-instruction">Change at <strong>${escapeHtml(start.name)}</strong>.</li>`
          : "";
        previousRide = leg;
        return `${transfer}<li>Take ${leg.mode === "metro" ? "the Metro" : "bus"} <strong>${escapeHtml(routeLabel)}</strong> from ${escapeHtml(start.name)} to ${escapeHtml(end.name)}.</li>`;
      });
      const destinationInstruction = option.journey.destinationWalkingKm > 0
        ? `<li>From <strong>${escapeHtml(option.to.name)}</strong>, walk about ${walkingTime(option.journey.destinationWalkingKm)} to <strong>${escapeHtml(destinationName)}</strong>.</li>`
        : `<li>Arrive at <strong>${escapeHtml(option.to.name)}</strong>, near ${escapeHtml(destinationName)}.</li>`;
      const estimatedMinutes = totalEstimatedMinutes(option);
      const routeParams = new URLSearchParams({
        network: "cairo-transit",
        [`from${option.mode}Id`]: option.from.id,
        [`to${option.mode}Id`]: option.to.id,
        [`from${option.mode}WalkKm`]: option.journey.originWalkingKm.toFixed(3),
        [`to${option.mode}WalkKm`]: option.journey.destinationWalkingKm.toFixed(3),
        originName,
        destinationName,
      });
      const routeData = routeParams.toString();
      const advice = heading === "Fastest estimated route"
        ? routeModeAdvice(option)
        : fewestTransfers && fastest && !sameFastestAndFewest &&
          option === fewestTransfers &&
          totalEstimatedMinutes(option) > totalEstimatedMinutes(fastest)
          ? `About ${Math.round(totalEstimatedMinutes(option) - totalEstimatedMinutes(fastest))} min slower than the fastest option, with fewer transfers.`
          : "";

      return `
        <article class="card">
          <div class="route-top">
            <div>
              <h2>${heading}</h2>
              <p class="route-mode-label"><span class="route-mode-icons">${modeIcons}</span><strong>${modeLabel}</strong> · ${escapeHtml(originName)} → ${escapeHtml(destinationName)}</p>
              ${advice ? `<p class="route-insight">${advice}</p>` : ""}
            </div>
            <div class="route-time-save">
              <div class="route-duration">≈ ${Math.round(estimatedMinutes)} min</div>
              <button type="button" class="btn btn-secondary btn-small save-trip-btn"
                      data-route-data="${escapeHtml(routeData)}">Save trip</button>
              <span class="save-trip-status muted" aria-live="polite"></span>
            </div>
          </div>
          <div class="route-meta">
            <span class="pill">${option.journey.stopCount} ${option.journey.stopCount === 1 ? "stop" : "stops"}</span>
            <span class="pill">${option.journey.transfers} ${option.journey.transfers === 1 ? "transfer" : "transfers"}</span>
          </div>
          <ol class="legs-list">
            ${accessInstruction}
            ${legs.join("")}
            ${destinationInstruction}
          </ol>
        </article>`;
    }

    const displayedOptions = [
      { option: fastest, heading: "Fastest estimated route" },
      ...(sameFastestAndFewest ? [] : [{ option: fewestTransfers, heading: "Fewest transfers" }])
    ];
    listEl.innerHTML = displayedOptions
      .map(({ option, heading }) => renderOption(option, heading))
      .join("");
    listEl.querySelectorAll(".save-trip-btn").forEach((button) => {
      button.addEventListener("click", async () => {
        const status = button.parentElement.querySelector(".save-trip-status");
        button.disabled = true;
        try {
          const saved = await MASAR_STORAGE.toggleSavedTrip({
            origin: originName,
            destination: destinationName,
            route_data: button.dataset.routeData
          });
          listEl.querySelectorAll(".save-trip-btn").forEach((matchingButton) => {
            if (matchingButton.dataset.routeData === button.dataset.routeData) {
              matchingButton.textContent = saved ? "Remove saved trip" : "Save trip";
            }
          });
          status.textContent = saved ? "Saved to your Saved tab." : "Trip removed from Saved.";
        } catch (error) {
          console.error("Could not save this trip.", error);
          status.textContent = "Could not save trip. Please try again.";
        } finally {
          button.disabled = false;
        }
      });
    });
    MASAR_STORAGE.getSavedTrips().then((saved) => {
      listEl.querySelectorAll(".save-trip-btn").forEach((button) => {
        const isSaved = saved.some((trip) =>
          trip.origin === originName &&
          trip.destination === destinationName &&
          trip.route_data === button.dataset.routeData
        );
        if (isSaved) button.textContent = "Remove saved trip";
      });
    }).catch((error) => {
      console.error("Could not check saved trip status.", error);
      listEl.querySelectorAll(".save-trip-status").forEach((status) => {
        status.textContent = "Save status unavailable.";
      });
    });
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
    const startSelect = document.getElementById("metro-start-station");
    const endSelect = document.getElementById("metro-end-station");
    const routeStatus = document.getElementById("metro-route-status");
    const routeSummary = document.getElementById("metro-route-summary");
    [startSelect, endSelect].forEach((select) => {
      const placeholder = document.createElement("option");
      placeholder.value = "";
      placeholder.textContent = "Choose a station";
      placeholder.disabled = true;
      placeholder.selected = true;
      select.appendChild(placeholder);
      CAIRO_METRO_DATA.lines.forEach((line) => {
        const group = document.createElement("optgroup");
        group.label = MASAR_CAIRO_MAP.getLineLabel(line);
        line.stationIds.forEach((stationId) => {
          const station = MASAR_CAIRO_MAP.stationById.get(stationId);
          const option = document.createElement("option");
          option.value = station.id;
          option.textContent = station.lines.length > 1
            ? `${station.name} · interchange`
            : station.name;
          group.appendChild(option);
        });
        select.appendChild(group);
      });
    });
    const metroMap = MASAR_CAIRO_MAP.mount();
    document.getElementById("metro-route-form").addEventListener("submit", (event) => {
      event.preventDefault();
      if (!startSelect.value || !endSelect.value) {
        routeStatus.textContent = "Choose both a starting and ending station.";
        return;
      }
      if (startSelect.value === endSelect.value) {
        routeStatus.textContent = "Choose two different stations to show a route.";
        routeSummary.hidden = true;
        return;
      }
      const journey = MASAR_CAIRO_MAP.planJourney(startSelect.value, endSelect.value);
      if (!journey) {
        routeStatus.textContent = "No Metro route was found between those stations.";
        routeSummary.hidden = true;
        return;
      }
      metroMap.showJourney(journey);
      const stops = Math.max(0, journey.stationIds.length - 1);
      const minutes = Math.round(stops * 1.5);
      routeStatus.textContent = `${stops} stops · ${journey.transfers} ${journey.transfers === 1 ? "transfer" : "transfers"} · about ${minutes} minutes`;
      routeSummary.innerHTML = `<li><strong>${stops} stops · about ${minutes} minutes</strong></li>` + journey.segments.map((segment, index) => {
        const line = CAIRO_METRO_DATA.lines.find((item) => item.id === segment.lineId);
        const from = MASAR_CAIRO_MAP.getTransitStop(segment.fromId);
        const to = MASAR_CAIRO_MAP.getTransitStop(segment.toId);
        const transfer = index > 0
          ? `<li class="metro-transfer-instruction">Change lines at <strong>${escapeHtml(from.name)}</strong>.</li>`
          : "";
        return `${transfer}<li>Take ${escapeHtml(MASAR_CAIRO_MAP.getLineLabel(line))} from <strong>${escapeHtml(from.name)}</strong> to <strong>${escapeHtml(to.name)}</strong>.</li>`;
      }).join("");
      routeSummary.hidden = false;
    });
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
      let saved;
      try {
        saved = await MASAR_STORAGE.getSavedTrips();
      } catch (error) {
        console.error("Could not load saved trips.", error);
        listEl.innerHTML = `
          <div class="card">
            <p class="muted">Could not load your saved trips. Please try again later.</p>
          </div>
        `;
        return;
      }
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
              <strong>${escapeHtml(t.origin)}</strong> → <strong>${escapeHtml(t.destination)}</strong>
            </div>
            <div style="display:flex;gap:8px;">
              <a class="btn btn-primary btn-small"
                 href="${t.route_data ? `journey.html?${escapeHtml(t.route_data)}` : `journey.html?from=${encodeURIComponent(t.origin)}&to=${encodeURIComponent(t.destination)}`}">
                View routes
              </a>
              <button type="button" class="btn btn-secondary btn-small remove-btn"
                      data-origin="${escapeHtml(t.origin)}" data-destination="${escapeHtml(t.destination)}"
                      data-route-data="${escapeHtml(t.route_data || "")}">
                Remove
              </button>
            </div>
          </article>
        `
        )
        .join("");

      listEl.querySelectorAll(".remove-btn").forEach((btn) => {
        btn.addEventListener("click", async () => {
          btn.disabled = true;
          try {
            await MASAR_STORAGE.toggleSavedTrip({
              origin: btn.dataset.origin,
              destination: btn.dataset.destination,
              route_data: btn.dataset.routeData
            });
            await renderSaved();
          } catch (error) {
            console.error("Could not remove saved trip.", error);
            btn.textContent = "Could not remove; try again";
            btn.disabled = false;
          }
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