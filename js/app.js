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
    const originInput = document.getElementById("origin-input");
    const map = MASAR_CAIRO_MAP;
    const placePicker = MASAR_PLACE_MAP.mount({
      onOriginSelected(origin) {
        document.getElementById("origin-status").textContent = origin.source === "gps"
          ? `Current location pinned (GPS accuracy ±${Math.round(origin.accuracy)} m).`
          : `Starting point selected: ${origin.name}.`;
      }
    });
    const quickChips = document.getElementById("quick-chips");
    const quickPlaceManager = document.querySelector(".quick-place-manager");
    const quickPlaceStatus = document.getElementById("quick-place-status");
    const quickPlaces = {};
    const customPlaces = new Map();
    let recentSearches = [];
    let recentSearchError = "";
    const placeSlots = [
      { slot: "home", label: "Home", icon: "⌂" },
      { slot: "campus", label: "Campus", icon: "🎓" }
    ];

    function renderQuickChips() {
      const placeChips = placeSlots.map(({ slot, label, icon }) => {
        const place = quickPlaces[slot];
        const placeTitle = place
          ? `${label}: ${place.name}`
          : `Set a personal ${label.toLowerCase()} location`;
        return `
          <button type="button" class="quick-chip quick-place-chip${place ? "" : " is-empty"}"
                  data-quick-place-slot="${slot}" title="${escapeHtml(placeTitle)}">
            <span aria-hidden="true">${icon}</span> ${label}
          </button>`;
      }).join("");
      const customChips = [...customPlaces.values()].map((place) => `
        <button type="button" class="quick-chip custom-quick-chip"
                data-custom-place-id="${Number(place.id)}" title="${escapeHtml(place.name)}">
          <span aria-hidden="true">⌖</span> ${escapeHtml(place.label)}
        </button>
      `).join("");
      const recentChips = recentSearches.map((search, index) => `
        <button type="button" class="quick-chip" data-search-index="${index}"
                title="${escapeHtml(`${search.origin_name} → ${search.destination_name}`)}">
          <span aria-hidden="true">◷</span> ${escapeHtml(search.destination_name)}
        </button>
      `).join("");
      const addChip = `
        <button type="button" class="quick-chip quick-chip-add" data-open-custom-place>
          <span aria-hidden="true">＋</span> Add custom
        </button>`;
      const recentMessage = recentSearchError
        ? `<span class="muted">${escapeHtml(recentSearchError)}</span>`
        : recentSearches.length
          ? ""
          : '<span class="muted">Recent destinations appear here after your first search.</span>';
      quickChips.innerHTML = `${placeChips}${customChips}${recentChips}${addChip}${recentMessage}`;

      quickChips.querySelectorAll("[data-quick-place-slot]").forEach((button) => {
        button.addEventListener("click", () => {
          const place = quickPlaces[button.dataset.quickPlaceSlot];
          if (place) {
            placePicker.setDestination(place);
            return;
          }
          quickPlaceManager.open = true;
          quickPlaceStatus.textContent = "Select a place on the map or search for it, then save it as Home or Campus.";
        });
      });

      quickChips.querySelectorAll("[data-search-index]").forEach((button) => {
        button.addEventListener("click", () => {
          const search = recentSearches[Number(button.dataset.searchIndex)];
          const destinationLat = Number(search.destination_lat);
          const destinationLon = Number(search.destination_lon);
          const originLat = Number(search.origin_lat);
          const originLon = Number(search.origin_lon);
          const destinationPoint = {
            name: search.destination_name,
            lat: destinationLat,
            lon: destinationLon
          };
          const originPoint = {
            name: search.origin_name,
            lat: originLat,
            lon: originLon
          };

          if (search.destination_lat !== null && search.destination_lat !== "" &&
              search.destination_lon !== null && search.destination_lon !== "" &&
              Number.isFinite(destinationPoint.lat) && Number.isFinite(destinationPoint.lon)) {
            placePicker.setDestination(destinationPoint);
          } else {
            placePicker.clearDestination();
            destinationInput.value = search.destination_name;
            placePicker.searchPlace();
          }
          if (search.origin_lat !== null && search.origin_lat !== "" &&
              search.origin_lon !== null && search.origin_lon !== "" &&
              Number.isFinite(originPoint.lat) && Number.isFinite(originPoint.lon)) {
            placePicker.setOrigin(originPoint);
          } else {
            placePicker.clearOrigin({ clearInput: true });
            if (search.origin_name === "Current location") {
              document.getElementById("origin-status").textContent =
                "Choose Use my current location to refresh your starting point.";
            } else {
              originInput.value = search.origin_name;
              document.getElementById("origin-status").textContent =
                "Search and select this starting point, or choose your current location.";
            }
          }
        });
      });
      quickChips.querySelectorAll("[data-custom-place-id]").forEach((button) => {
        button.addEventListener("click", () => {
          const place = customPlaces.get(Number(button.dataset.customPlaceId));
          if (place) placePicker.setDestination(place);
        });
      });
      quickChips.querySelector("[data-open-custom-place]").addEventListener("click", () => {
        quickPlaceManager.open = true;
        document.getElementById("custom-place-label").focus();
      });
      document.getElementById("clear-home-place").disabled = !quickPlaces.home;
      document.getElementById("clear-campus-place").disabled = !quickPlaces.campus;
      const customPlaceList = document.getElementById("custom-place-list");
      customPlaceList.innerHTML = customPlaces.size
        ? [...customPlaces.values()].map((place) => `
            <div class="custom-place-row">
              <span>${escapeHtml(place.label)}</span>
              <button type="button" class="btn btn-secondary btn-small"
                      data-delete-custom-place-id="${Number(place.id)}">Remove</button>
            </div>
          `).join("")
        : '<span class="muted">No custom chips saved yet.</span>';
      customPlaceList.querySelectorAll("[data-delete-custom-place-id]").forEach((button) => {
        button.addEventListener("click", () => {
          removeCustomPlace(Number(button.dataset.deleteCustomPlaceId), button);
        });
      });
    }

    MASAR_STORAGE.getRecentSearches().then((searches) => {
      recentSearches = searches;
      renderQuickChips();
    }).catch((error) => {
      console.error("Could not load recent searches.", error);
      recentSearchError = "Recent searches are unavailable right now.";
      renderQuickChips();
    });

    MASAR_STORAGE.getQuickPlaces().then(({ places, customPlaces: savedCustomPlaces }) => {
      places.forEach((place) => {
        quickPlaces[place.slot] = place;
      });
      savedCustomPlaces.forEach((place) => {
        customPlaces.set(Number(place.id), place);
      });
      renderQuickChips();
    }).catch((error) => {
      console.error("Could not load quick places.", error);
      quickPlaceStatus.textContent = "Saved Home and Campus places are unavailable right now.";
    });

    async function saveQuickPlace(slot) {
      const destination = placePicker.getDestination();
      const label = slot === "home" ? "Home" : "Campus";
      if (!destination) {
        quickPlaceStatus.textContent = "Select a destination on the map or search for one before saving.";
        quickPlaceManager.open = true;
        return;
      }

      const button = document.getElementById(`save-${slot}-place`);
      button.disabled = true;
      quickPlaceStatus.textContent = `Saving ${label} for your account…`;
      try {
        const place = await MASAR_STORAGE.saveQuickPlace({
          slot,
          name: destination.name,
          lat: destination.lat,
          lon: destination.lon
        });
        quickPlaces[slot] = place;
        renderQuickChips();
        quickPlaceStatus.textContent = `${label} saved to your account.`;
      } catch (error) {
        console.error(`Could not save the ${label.toLowerCase()} quick place.`, error);
        quickPlaceStatus.textContent = `Could not save ${label}. Please try again.`;
      } finally {
        button.disabled = false;
      }
    }

    async function clearQuickPlace(slot) {
      const label = slot === "home" ? "Home" : "Campus";
      const button = document.getElementById(`clear-${slot}-place`);
      button.disabled = true;
      try {
        await MASAR_STORAGE.deleteQuickPlace(slot);
        delete quickPlaces[slot];
        renderQuickChips();
        quickPlaceStatus.textContent = `${label} shortcut cleared.`;
      } catch (error) {
        console.error(`Could not clear the ${label.toLowerCase()} quick place.`, error);
        quickPlaceStatus.textContent = `Could not clear ${label}. Please try again.`;
        button.disabled = false;
      }
    }

    async function addCustomPlace() {
      const input = document.getElementById("custom-place-label");
      const label = input.value.trim();
      const destination = placePicker.getDestination();
      if (!label || label.length > 100) {
        quickPlaceStatus.textContent = "Enter a custom chip name of 1–100 characters.";
        quickPlaceManager.open = true;
        input.focus();
        return;
      }
      if (!destination) {
        quickPlaceStatus.textContent = "Select a destination on the map or search for one before adding a chip.";
        quickPlaceManager.open = true;
        return;
      }

      const button = document.getElementById("save-custom-place");
      button.disabled = true;
      quickPlaceStatus.textContent = `Saving ${label} for your account…`;
      try {
        const place = await MASAR_STORAGE.saveCustomQuickPlace({
          label,
          name: destination.name,
          lat: destination.lat,
          lon: destination.lon
        });
        customPlaces.set(Number(place.id), place);
        input.value = "";
        renderQuickChips();
        quickPlaceStatus.textContent = `${label} custom chip saved to your account.`;
      } catch (error) {
        console.error("Could not save the custom quick place.", error);
        quickPlaceStatus.textContent = "Could not save the custom chip. Please try again.";
      } finally {
        button.disabled = false;
      }
    }

    async function removeCustomPlace(id, button) {
      button.disabled = true;
      try {
        await MASAR_STORAGE.deleteCustomQuickPlace(id);
        customPlaces.delete(id);
        renderQuickChips();
        quickPlaceStatus.textContent = "Custom chip removed from your account.";
      } catch (error) {
        console.error("Could not remove the custom quick place.", error);
        quickPlaceStatus.textContent = "Could not remove the custom chip. Please try again.";
        button.disabled = false;
      }
    }

    document.getElementById("save-home-place").addEventListener("click", () => saveQuickPlace("home"));
    document.getElementById("save-campus-place").addEventListener("click", () => saveQuickPlace("campus"));
    document.getElementById("clear-home-place").addEventListener("click", () => clearQuickPlace("home"));
    document.getElementById("clear-campus-place").addEventListener("click", () => clearQuickPlace("campus"));
    document.getElementById("save-custom-place").addEventListener("click", addCustomPlace);

    document.getElementById("swap-locations-btn").addEventListener("click", () => {
      const origin = placePicker && placePicker.getOrigin();
      const destination = placePicker && placePicker.getDestination();
      if (!origin || !destination) {
        placeStatus.textContent = "Select both locations before swapping them.";
        return;
      }
      placePicker.setOrigin({
        name: destination.name,
        placeName: destination.placeName,
        fullAddress: destination.fullAddress,
        subtitle: destination.subtitle,
        lat: destination.lat,
        lon: destination.lon
      });
      placePicker.setDestination({
        name: origin.name,
        placeName: origin.placeName,
        fullAddress: origin.fullAddress,
        subtitle: origin.subtitle,
        lat: origin.lat,
        lon: origin.lon,
        source: origin.source
      });
      placeStatus.textContent = "";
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
      const originDetails = placeForRouteCard(origin, "Current location");
      const destinationDetails = placeForRouteCard(selectedPlace || to, to ? to.name : "Destination");
      const originName = originDetails.name;
      const destinationName = destinationDetails.name;
      let recentSearchFailed = false;
      try {
        await MASAR_STORAGE.recordRecentSearch({
          origin_name: originName,
          destination_name: destinationName,
          origin_source: origin.source,
          origin_lat: origin.source === "manual" ? origin.lat : null,
          origin_lon: origin.source === "manual" ? origin.lon : null,
          destination_source: destination.source || "manual",
          destination_lat: destination.source === "gps" ? null : destination.lat,
          destination_lon: destination.source === "gps" ? null : destination.lon
        });
      } catch (error) {
        console.error("Could not save this search to recent searches.", error);
        recentSearchFailed = true;
        placeStatus.textContent = "Your route will open, but this search could not be saved to your quick chips.";
      }
      window.location.href = transitRouteUrl(
        pairs,
        originName,
        destinationName,
        recentSearchFailed,
        { origin: originDetails, destination: destinationDetails }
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

  function cleanPlaceName(value) {
    const text = String(value || "").trim();
    const nameBeforeAddress = text.split(/\s+[—–]\s+/)[0].trim();
    return nameBeforeAddress.split(",")[0].trim() || nameBeforeAddress || text;
  }

  function placeForRouteCard(place, fallbackName) {
    const placeName = place && typeof place.placeName === "string"
      ? place.placeName.trim()
      : "";
    return {
      name: placeName || cleanPlaceName((place && place.name) || fallbackName),
      subtitle: place && typeof place.subtitle === "string" ? place.subtitle.trim() : "",
      fullAddress: place && typeof place.fullAddress === "string" ? place.fullAddress.trim() : ""
    };
  }

  function transitRouteUrl(
    pairs,
    originName,
    destinationName,
    recentSearchFailed = false,
    placeContext = null
  ) {
    const params = new URLSearchParams({ network: "cairo-transit", originName, destinationName });
    if (recentSearchFailed) params.set("recentSaveFailed", "1");
    const hasPlaceDetails = placeContext && [placeContext.origin, placeContext.destination]
      .some((place) => place && (
        place.subtitle ||
        (place.fullAddress && place.fullAddress.toLowerCase() !== place.name.toLowerCase())
      ));
    if (hasPlaceDetails) {
      const contextId = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
      try {
        sessionStorage.setItem(`masar-journey-display-${contextId}`, JSON.stringify(placeContext));
        params.set("displayContext", contextId);
      } catch (error) {
        console.error("Could not preserve geocoded address details for the route results.", error);
      }
    }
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

  function getJourneyDisplayContext(params) {
    const contextId = params.get("displayContext");
    if (!contextId || !/^[a-zA-Z0-9-]{1,100}$/.test(contextId)) return null;
    try {
      const rawContext = sessionStorage.getItem(`masar-journey-display-${contextId}`);
      if (!rawContext) return null;
      const context = JSON.parse(rawContext);
      const normalize = (place, fallbackName) => ({
        name: typeof place?.name === "string" ? place.name : fallbackName,
        subtitle: typeof place?.subtitle === "string" ? place.subtitle : "",
        fullAddress: typeof place?.fullAddress === "string" ? place.fullAddress : ""
      });
      return {
        origin: normalize(context.origin, params.get("originName") || "Current location"),
        destination: normalize(context.destination, params.get("destinationName") || "your destination")
      };
    } catch (error) {
      console.error("Could not read the temporary route address details.", error);
      return null;
    }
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
    const displayContext = getJourneyDisplayContext(params);
    const originName = displayContext
      ? displayContext.origin.name
      : params.get("originName") || "Current location";
    const destinationName = displayContext
      ? displayContext.destination.name
      : params.get("destinationName") || "your destination";
    const originDetails = displayContext
      ? displayContext.origin
      : { name: originName, subtitle: "", fullAddress: "" };
    const destinationDetails = displayContext
      ? displayContext.destination
      : { name: destinationName, subtitle: "", fullAddress: "" };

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
      `${originName} → ${destinationName}${params.get("recentSaveFailed") === "1" ? " · This search could not be saved to your quick chips." : ""}`;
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

      const journeyLegs = Array.isArray(option.journey.legs) ? option.journey.legs : [];
      const isWalkingLeg = (leg) => {
        const mode = String(leg.mode || "").toLowerCase();
        return leg.kind === "walk" || mode === "walk" || mode === "walking";
      };
      const transitLegs = journeyLegs.filter((leg) =>
        !isWalkingLeg(leg) && (leg.kind === "ride" || leg.mode)
      );
      const rideModes = new Set(transitLegs.map((leg) => String(leg.mode || "").toLowerCase()));
      const hasMetro = [...rideModes].some((mode) => /metro|rail|train/.test(mode));
      const hasBus = [...rideModes].some((mode) => /bus|shuttle/.test(mode));
      const modeLabel = hasMetro && hasBus
        ? "Metro + Bus"
        : hasMetro ? "Metro only"
          : hasBus ? "Bus only" : "Walking";
      const numericValue = (value, fallback = 0) => {
        const number = Number(value);
        return Number.isFinite(number) && number >= 0 ? number : fallback;
      };
      const estimatedMinutes = numericValue(
        option.journey.totalDurationMinutes,
        numericValue(
          option.journey.durationMinutes,
          numericValue(option.journey.estimatedMinutes, totalEstimatedMinutes(option))
        )
      );
      const stopCount = numericValue(option.journey.stopCount);
      const transferCount = numericValue(option.journey.transfers);
      const walkingKm = numericValue(option.journey.walkingKm,
        numericValue(option.journey.originWalkingKm) +
        numericValue(option.journey.destinationWalkingKm) +
        journeyLegs
          .filter(isWalkingLeg)
          .reduce((total, leg) => total + numericValue(leg.distanceKm || leg.distance_km), 0)
      );
      const walkingMinutes = numericValue(
        option.journey.totalWalkingMinutes,
        numericValue(option.journey.walkingMinutes,
          walkingKm > 0 ? Math.max(1, Math.round((walkingKm / 4.5) * 60)) : 0
        )
      );
      const walkingDuration = (distanceKm) =>
        Math.max(1, Math.round((numericValue(distanceKm) / 4.5) * 60));
      const legWalkingDuration = (leg) => numericValue(
        leg.durationMinutes,
        numericValue(leg.duration_minutes,
          numericValue(leg.walkingMinutes,
            numericValue(leg.estimatedMinutes,
              walkingDuration(leg.durationKm || leg.distanceKm || leg.distance_km)
            )
          )
        )
      );
      const pluralize = (count, singular, plural = `${singular}s`) =>
        `${count} ${count === 1 ? singular : plural}`;
      const addressDisclosure = [originDetails, destinationDetails].some((place) =>
        place.fullAddress && place.fullAddress.toLowerCase() !== place.name.toLowerCase()
      )
        ? `<details class="route-address-disclosure">
             <summary>Full addresses</summary>
             <dl>
               <div><dt>From</dt><dd>${escapeHtml(originDetails.fullAddress || originName)}</dd></div>
               <div><dt>To</dt><dd>${escapeHtml(destinationDetails.fullAddress || destinationName)}</dd></div>
             </dl>
           </details>`
        : "";
      const timeline = [`
        <li class="route-timeline-item route-timeline-origin">
          <span class="route-timeline-marker" aria-hidden="true">
            <svg viewBox="0 0 24 24"><path d="M12 21s7-6.1 7-12a7 7 0 1 0-14 0c0 5.9 7 12 7 12Z"/><circle cx="12" cy="9" r="2.2"/></svg>
          </span>
          <div class="route-timeline-content">
            <span class="route-step-kicker">START</span>
            <strong>${escapeHtml(originName)}</strong>
            ${originDetails.subtitle ? `<small>${escapeHtml(originDetails.subtitle)}</small>` : ""}
          </div>
        </li>
      `];
      let previousRide = null;
      if (numericValue(option.journey.originWalkingKm) > 0) {
        const startName = option.from.name || "Nearby stop";
        const duration = walkingDuration(option.journey.originWalkingKm);
        timeline.push(`
          <li class="route-timeline-item is-walk">
            <span class="route-timeline-marker route-walk-marker" aria-hidden="true">
              <svg viewBox="0 0 24 24"><circle cx="14.5" cy="4.5" r="2"/><path d="m12 8-3 4 3 2 1 5m-4-7-3 4m7-5 4 2m-5-3 3-3"/></svg>
            </span>
            <div class="route-timeline-content">
              <div class="route-step-heading">
                <span class="route-step-label">Walk ~${duration} min</span>
                <span class="route-step-kicker">WALK</span>
              </div>
              <p>From <strong>${escapeHtml(originName)}</strong> to <strong>${escapeHtml(startName)}</strong></p>
            </div>
          </li>
        `);
      }

      journeyLegs.forEach((leg) => {
        const mode = String(leg.mode || "").toLowerCase();
        const isWalking = isWalkingLeg(leg);
        const start = MASAR_CAIRO_MAP.getTransitStop(leg.fromId);
        const end = MASAR_CAIRO_MAP.getTransitStop(leg.toId);
        const startName = (start && start.name) || leg.fromName || "Previous stop";
        const endName = (end && end.name) || leg.toName || "Next stop";
        if (isWalking) {
          const duration = legWalkingDuration(leg);
          timeline.push(`
            <li class="route-timeline-item is-walk">
              <span class="route-timeline-marker route-walk-marker" aria-hidden="true">
                <svg viewBox="0 0 24 24"><circle cx="14.5" cy="4.5" r="2"/><path d="m12 8-3 4 3 2 1 5m-4-7-3 4m7-5 4 2m-5-3 3-3"/></svg>
              </span>
              <div class="route-timeline-content">
                <div class="route-step-heading">
                  <span class="route-step-label">Walk ~${duration} min</span>
                  <span class="route-step-kicker">WALK</span>
                </div>
                <p>From <strong>${escapeHtml(startName)}</strong> to <strong>${escapeHtml(endName)}</strong></p>
              </div>
            </li>
          `);
          return;
        }

        const isMetro = /metro|rail|train/.test(mode);
        const routeIdValue = leg.routeId || leg.route_id ||
          (leg.route && (leg.route.id || leg.route.route_id));
        const route = leg.route && typeof leg.route === "object"
          ? leg.route
          : isMetro
            ? MASAR_CAIRO_MAP.lineById.get(routeIdValue)
            : CAIRO_BUS_DATA.routes.find((item) => item.id === routeIdValue);
        const routeName = leg.lineName || leg.line_name || leg.routeName ||
          (route && (route.name || route.shortName || route.short_name)) ||
          (isMetro ? "Metro line" : mode ? mode.toUpperCase() : "Transit");
        const routeDescription = leg.longName || leg.long_name || leg.description ||
          (route && (route.longName || route.long_name || route.description)) || "";
        const vehicleDetails = [
          ...(Array.isArray(leg.vehicleDetails) ? leg.vehicleDetails : []),
          ...(Array.isArray(route && route.vehicleDetails) ? route.vehicleDetails : []),
          leg.vehicleType,
          leg.vehicle_type,
          leg.vehicle,
          leg.vehicleInfo,
          leg.vehicle_info,
          leg.agency && /bus|microbus|plate|paratransit|vehicle/i.test(leg.agency)
            ? leg.agency
            : "",
          leg.plate && `Plate ${leg.plate}`,
          leg.plateNumber && `Plate ${leg.plateNumber}`,
          leg.plate_number && `Plate ${leg.plate_number}`,
          leg.plateDetails,
          leg.plate_details,
          leg.plateColor && `${leg.plateColor} plate`,
          leg.plate_color && `${leg.plate_color} plate`,
          route && route.vehicleType,
          route && route.vehicle_type,
          route && route.vehicle,
          route && route.plate && `Plate ${route.plate}`,
          route && route.plate_color && `${route.plate_color} plate`,
          route && route.agency && /bus|microbus|plate|paratransit|vehicle/i.test(route.agency)
            ? route.agency
            : ""
        ].filter((detail, index, details) =>
          typeof detail === "string" && detail.trim() &&
          details.findIndex((value) => String(value).trim() === detail.trim()) === index
        );
        const serviceType = vehicleDetails.some((detail) => /microbus/i.test(detail))
          || /microbus/i.test(routeName) || mode === "microbus"
          ? "Microbus"
          : mode === "minibus" ? "Minibus" : isMetro ? "Metro" : "Bus";
        const transfer = previousRide &&
          (previousRide.mode !== leg.mode ||
            (previousRide.routeId || previousRide.route?.id) !== routeIdValue);
        if (transfer) {
          timeline.push(`
            <li class="route-timeline-item is-transfer">
              <span class="route-timeline-marker" aria-hidden="true">↔</span>
              <div class="route-timeline-content">
                <span class="route-step-kicker">TRANSFER</span>
                <p>Change at <strong>${escapeHtml(startName)}</strong></p>
              </div>
            </li>
          `);
        }
        previousRide = leg;
        const stopIds = Array.isArray(leg.stopIds) ? leg.stopIds : [];
        const intermediateStops = Array.isArray(leg.intermediateStops)
          ? leg.intermediateStops
              .map((stop) => typeof stop === "string" ? stop : stop && (stop.name || stop.stopName || stop.stop_name))
              .filter(Boolean)
          : Array.isArray(leg.stops)
            ? leg.stops
                .map((stop) => typeof stop === "string" ? stop : stop && (stop.name || stop.stopName || stop.stop_name))
                .filter(Boolean)
            : stopIds.slice(1, -1)
                .map((stopId) => MASAR_CAIRO_MAP.getTransitStop(stopId))
                .filter(Boolean)
                .map((stop) => stop.name);
        const stopDetails = intermediateStops.length
          ? `<details class="route-intermediate-stops">
               <summary>${pluralize(intermediateStops.length, "intermediate stop")}</summary>
               <ol>${intermediateStops.map((name) => `<li>${escapeHtml(name)}</li>`).join("")}</ol>
             </details>`
          : "";
        const routeCode = leg.routeCode || leg.routeShortName ||
          (route && (route.shortName || route.short_name)) ||
          (isMetro && routeIdValue ? routeIdValue : "");
        const routeBadge = routeCode
          ? `<span class="route-line-code">${escapeHtml(routeCode)}</span>`
          : "";
        const serviceBadges = vehicleDetails.map((detail) =>
          `<span class="route-service-badge">${escapeHtml(detail)}</span>`
        ).join("");
        const legDuration = Number(leg.durationMinutes || leg.estimatedMinutes);
        const durationBadge = Number.isFinite(legDuration) && legDuration > 0
          ? `<span class="route-step-duration">~${Math.round(legDuration)} min</span>`
          : "";
        const legStopCount = Array.isArray(leg.stops)
          ? leg.stops.length
          : numericValue(leg.stopCount,
            numericValue(leg.stopsCount,
              numericValue(leg.stops, Math.max(0, stopIds.length - 1))
            )
          );
        const stopCountLabel = legStopCount > 0
          ? pluralize(legStopCount, "stop")
          : "";
        timeline.push(`
          <li class="route-timeline-item is-transit">
            <span class="route-timeline-marker route-transit-marker" aria-hidden="true">
              <img src="assets/${isMetro ? "metro.svg" : "bus.svg"}" alt="" />
            </span>
            <div class="route-timeline-content">
              <div class="route-step-heading">
                <span class="route-transit-badge">${escapeHtml(serviceType)}</span>
                ${durationBadge}
              </div>
              <div class="route-transit-title">
                <strong>${escapeHtml(routeName)}</strong>
                ${routeBadge}
              </div>
              ${routeDescription ? `<p class="route-transit-description">${escapeHtml(routeDescription)}</p>` : ""}
              ${serviceBadges ? `<div class="route-service-details">${serviceBadges}</div>` : ""}
              <div class="route-step-stops">
                <div><span>BOARD</span><strong>${escapeHtml(startName)}</strong></div>
                <div><span>ALIGHT</span><strong>${escapeHtml(endName)}</strong></div>
              </div>
              ${stopCountLabel ? `<span class="route-leg-stop-count">${escapeHtml(stopCountLabel)}</span>` : ""}
              ${stopDetails}
            </div>
          </li>
        `);
      });
      if (numericValue(option.journey.destinationWalkingKm) > 0) {
        const duration = walkingDuration(option.journey.destinationWalkingKm);
        timeline.push(`
          <li class="route-timeline-item is-walk">
            <span class="route-timeline-marker route-walk-marker" aria-hidden="true">
              <svg viewBox="0 0 24 24"><circle cx="14.5" cy="4.5" r="2"/><path d="m12 8-3 4 3 2 1 5m-4-7-3 4m7-5 4 2m-5-3 3-3"/></svg>
            </span>
            <div class="route-timeline-content">
              <div class="route-step-heading">
                <span class="route-step-label">Walk ~${duration} min</span>
                <span class="route-step-kicker">WALK</span>
              </div>
              <p>From <strong>${escapeHtml(option.to.name)}</strong> to <strong>${escapeHtml(destinationName)}</strong></p>
            </div>
          </li>
        `);
      }
      timeline.push(`
        <li class="route-timeline-item route-timeline-arrival">
          <span class="route-timeline-marker" aria-hidden="true">
            <svg viewBox="0 0 24 24"><path d="M12 21s7-6.1 7-12a7 7 0 1 0-14 0c0 5.9 7 12 7 12Z"/><path d="m9 9 2 2 4-4"/></svg>
          </span>
          <div class="route-timeline-content">
            <span class="route-step-kicker">ARRIVE</span>
            <strong>${escapeHtml(destinationName)}</strong>
            ${destinationDetails.subtitle ? `<small>${escapeHtml(destinationDetails.subtitle)}</small>` : ""}
          </div>
        </li>
      `);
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
        <article class="card route-result-card">
          <div class="route-result-header">
            <div class="route-result-eyebrow">
              <h2 class="route-result-rank">${escapeHtml(heading.toUpperCase())}</h2>
              <span class="route-mode-pill">${escapeHtml(modeLabel)}</span>
            </div>
            <div class="route-location-summary">
              <div class="route-place-summary">
                <span>FROM</span>
                <strong>${escapeHtml(originName)}</strong>
                ${originDetails.subtitle ? `<small>${escapeHtml(originDetails.subtitle)}</small>` : ""}
              </div>
              <span class="route-place-arrow" aria-hidden="true">→</span>
              <div class="route-place-summary">
                <span>TO</span>
                <strong>${escapeHtml(destinationName)}</strong>
                ${destinationDetails.subtitle ? `<small>${escapeHtml(destinationDetails.subtitle)}</small>` : ""}
              </div>
            </div>
          </div>
          <div class="route-hero-row">
            <div class="route-hero-duration">
              <span>Total estimated time</span>
              <strong>≈ ${Math.round(estimatedMinutes)} min</strong>
            </div>
            <div class="route-save-wrap">
              <button type="button" class="btn btn-secondary save-trip-btn"
                      aria-pressed="false" aria-label="Save trip"
                      data-route-data="${escapeHtml(routeData)}">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 4.75A1.75 1.75 0 0 1 7.75 3h8.5A1.75 1.75 0 0 1 18 4.75V21l-6-4-6 4V4.75Z"/></svg>
                <span class="save-trip-label">Save trip</span>
              </button>
              <span class="save-trip-status muted" aria-live="polite"></span>
            </div>
          </div>
          <div class="route-meta">
            <span class="route-stat-pill">${pluralize(stopCount, "stop")}</span>
            <span class="route-stat-pill">${pluralize(transferCount, "transfer")}</span>
            <span class="route-stat-pill">${walkingMinutes} min walk</span>
          </div>
          ${addressDisclosure}
          ${advice ? `<p class="route-insight">${escapeHtml(advice)}</p>` : ""}
          <ol class="route-timeline">
            ${timeline.join("")}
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
              matchingButton.setAttribute("aria-pressed", saved ? "true" : "false");
              matchingButton.setAttribute("aria-label", saved ? "Remove saved trip" : "Save trip");
              matchingButton.classList.toggle("is-saved", saved);
              matchingButton.querySelector(".save-trip-label").textContent = saved ? "Saved" : "Save trip";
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
    const mapElement = document.getElementById("journey-map");
    const mapSummary = document.getElementById("journey-map-summary");
    const mapOption = fastest || fewestTransfers;
    if (mapElement && mapOption && window.L) {
      const routeMap = L.map(mapElement).setView([30.0444, 31.2357], 11);
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
      }).addTo(routeMap);
      const journeyLegs = mapOption.journey.legs;
      const routeStops = journeyLegs.flatMap((leg) =>
        leg.stopIds || [leg.fromId, leg.toId]
      )
        .map((stopId) => MASAR_CAIRO_MAP.getTransitStop(stopId))
        .filter((stop) => stop && Number.isFinite(Number(stop.lat)) && Number.isFinite(Number(stop.lon)));
      const uniqueStops = [...new Map(routeStops.map((stop) => [stop.id, stop])).values()];
      if (uniqueStops.length) {
        const boundsPoints = uniqueStops.map((stop) => [Number(stop.lat), Number(stop.lon)]);
        const busLegs = journeyLegs.filter((leg) => leg.kind === "ride" && leg.mode === "bus");
        const fallbackLayers = new Map();
        journeyLegs.forEach((leg) => {
          const path = (leg.stopIds || [leg.fromId, leg.toId])
            .map((stopId) => MASAR_CAIRO_MAP.getTransitStop(stopId))
            .filter(Boolean)
            .map((stop) => [Number(stop.lat), Number(stop.lon)]);
          if (path.length < 2) return;
          if (leg.kind === "walk") {
            L.polyline(path, {
              color: "#748397",
              weight: 3,
              opacity: 0.8,
              dashArray: "5 7"
            }).addTo(routeMap);
          } else if (leg.mode === "metro") {
            L.polyline(path, { color: "#7664c8", weight: 5, opacity: 0.9 }).addTo(routeMap);
          } else {
            fallbackLayers.set(leg, L.polyline(path, {
              color: "#d18b35",
              weight: 4,
              opacity: 0.65,
              dashArray: "4 7"
            }).addTo(routeMap));
          }
        });
        const start = MASAR_CAIRO_MAP.getTransitStop(mapOption.journey.startStopId);
        const end = MASAR_CAIRO_MAP.getTransitStop(mapOption.journey.endStopId);
        uniqueStops.forEach((stop) => {
          const isStart = start && stop.id === start.id;
          const isEnd = end && stop.id === end.id;
          const marker = L.circleMarker([Number(stop.lat), Number(stop.lon)], {
            radius: isStart || isEnd ? 7 : 4,
            color: "#fff",
            weight: 2,
            fillColor: isStart ? "#155e9a" : isEnd ? "#c24b3b" : "#3889bd",
            fillOpacity: 1
          }).addTo(routeMap);
          marker.bindPopup(`${isStart ? "Starting stop: " : isEnd ? "Destination stop: " : ""}${escapeHtml(stop.name)}`);
        });
        routeMap.fitBounds(L.latLngBounds(boundsPoints).pad(0.18), { maxZoom: 14 });

        const distanceLabel = (distanceKm) => distanceKm < 1
          ? `${Math.round(distanceKm * 1000)} m`
          : `${distanceKm.toFixed(1)} km`;
        const distanceBetween = (first, second) => {
          const radians = (degrees) => degrees * Math.PI / 180;
          const latitudeDifference = radians(second.lat - first.lat);
          const longitudeDifference = radians(second.lon - first.lon);
          const value = Math.sin(latitudeDifference / 2) ** 2 +
            Math.cos(radians(first.lat)) * Math.cos(radians(second.lat)) *
            Math.sin(longitudeDifference / 2) ** 2;
          return 6371 * 2 * Math.atan2(Math.sqrt(value), Math.sqrt(1 - value));
        };
        const metroDistanceKm = journeyLegs
          .filter((leg) => leg.kind === "ride" && leg.mode === "metro")
          .reduce((total, leg) => {
            const stops = (leg.stopIds || [leg.fromId, leg.toId])
              .map((stopId) => MASAR_CAIRO_MAP.getTransitStop(stopId))
              .filter(Boolean);
            return total + stops.slice(1).reduce((distance, stop, index) =>
              distance + distanceBetween(stops[index], stop), 0);
          }, 0);
        let roadDistanceKm = 0;
        const roadNameDistances = new Map();
        const failedBusRoutes = [];
        if (mapSummary) {
          mapSummary.textContent = busLegs.length
            ? "Finding road paths through transit stops. OSRM receives transit-stop coordinates, not searched addresses."
            : "No bus road segments in this option. Metro and walking distances are approximate.";
        }

        async function addRoadPath(leg) {
          const stops = (leg.stopIds || [leg.fromId, leg.toId])
            .map((stopId) => MASAR_CAIRO_MAP.getTransitStop(stopId))
            .filter(Boolean);
          if (stops.length < 2) throw new Error("Bus route is missing mapped stops.");

          const maxWaypoints = 75;
          let fromIndex = 0;
          let roadCoordinates = [];
          let legRoadDistanceKm = 0;
          const legRoadNames = new Map();
          while (fromIndex < stops.length - 1) {
            const toIndex = Math.min(fromIndex + maxWaypoints - 1, stops.length - 1);
            const waypoints = stops.slice(fromIndex, toIndex + 1);
            const coordinateString = waypoints
              .map((stop) => `${Number(stop.lon).toFixed(6)},${Number(stop.lat).toFixed(6)}`)
              .join(";");
            const url = `https://router.project-osrm.org/route/v1/driving/${coordinateString}?overview=full&steps=true&geometries=geojson&alternatives=false`;
            const controller = new AbortController();
            const timeout = window.setTimeout(() => controller.abort(), 15000);
            try {
              const response = await fetch(url, { signal: controller.signal });
              if (!response.ok) throw new Error(`Road routing returned ${response.status}.`);
              const data = await response.json();
              const route = data.routes && data.routes[0];
              if (data.code !== "Ok" || !route || !route.geometry || !route.geometry.coordinates) {
                throw new Error(data.message || "No road route was returned.");
              }
              const routeDistance = Number(route.distance);
              if (!Number.isFinite(routeDistance) || routeDistance < 0 ||
                  route.geometry.coordinates.length < 2) {
                throw new Error("Road routing returned invalid distance or geometry.");
              }
              legRoadDistanceKm += routeDistance / 1000;
              roadCoordinates = roadCoordinates.concat(
                route.geometry.coordinates.slice(roadCoordinates.length ? 1 : 0)
              );
              (route.legs || []).forEach((routeLeg) => {
                (routeLeg.steps || []).forEach((step) => {
                  if (step.name && Number(step.distance) > 0) {
                    legRoadNames.set(
                      step.name,
                      (legRoadNames.get(step.name) || 0) + Number(step.distance)
                    );
                  }
                });
              });
              fromIndex = toIndex;
            } finally {
              window.clearTimeout(timeout);
            }
          }

          if (roadCoordinates.length < 2 ||
              roadCoordinates.some((coordinate) =>
                !Array.isArray(coordinate) || coordinate.length < 2 ||
                !Number.isFinite(Number(coordinate[0])) || Math.abs(Number(coordinate[0])) > 180 ||
                !Number.isFinite(Number(coordinate[1])) || Math.abs(Number(coordinate[1])) > 90
              )) {
            throw new Error("Road routing returned invalid geometry.");
          }
          const path = roadCoordinates.map(([longitude, latitude]) => [latitude, longitude]);
          const fallback = fallbackLayers.get(leg);
          if (fallback) routeMap.removeLayer(fallback);
          L.polyline(path, { color: "#1681bd", weight: 5, opacity: 0.95 }).addTo(routeMap);
          roadDistanceKm += legRoadDistanceKm;
          legRoadNames.forEach((distance, name) => {
            roadNameDistances.set(name, (roadNameDistances.get(name) || 0) + distance);
          });
          boundsPoints.push(...path);
        }

        (async () => {
          for (const leg of busLegs) {
            try {
              await addRoadPath(leg);
            } catch (error) {
              console.error("Could not load the road path for a bus leg.", error);
              failedBusRoutes.push(leg);
            }
          }

          const roads = [...roadNameDistances.entries()]
            .sort((first, second) => second[1] - first[1])
            .slice(0, 3)
            .map(([name]) => name);
          const summary = [];
          if (roadDistanceKm > 0) {
            const label = failedBusRoutes.length ? "Available bus road distance" : "Bus road distance";
            summary.push(`<strong>${label}:</strong> ${distanceLabel(roadDistanceKm)}`);
            summary.push(`<strong>Main roads:</strong> ${
              roads.length ? roads.map(escapeHtml).join(", ") : "names unavailable"
            }`);
          }
          if (metroDistanceKm > 0) {
            summary.push(`<strong>Metro:</strong> about ${distanceLabel(metroDistanceKm)} between stops`);
          }
          if (!summary.length) summary.push("No road distance was available for this route.");
          if (failedBusRoutes.length) {
            summary.push("One or more bus paths could not be routed; dashed lines are approximate.");
          }
          summary.push(busLegs.length
            ? "Bus paths via OSRM and OpenStreetMap; Metro and walking distances are estimates."
            : "Metro path and walking distances are estimates.");
          summary.push("Map: blue = bus roads, purple = Metro, dashed = walking or fallback.");
          if (mapSummary) mapSummary.innerHTML = summary.join(" · ");
          if (boundsPoints.length > uniqueStops.length) {
            routeMap.fitBounds(L.latLngBounds(boundsPoints).pad(0.18), { maxZoom: 14 });
          }
        })();
      }
    }
    MASAR_STORAGE.getSavedTrips().then((saved) => {
      listEl.querySelectorAll(".save-trip-btn").forEach((button) => {
        const isSaved = saved.some((trip) =>
          trip.origin === originName &&
          trip.destination === destinationName &&
          trip.route_data === button.dataset.routeData
        );
        button.setAttribute("aria-pressed", isSaved ? "true" : "false");
        button.setAttribute("aria-label", isSaved ? "Remove saved trip" : "Save trip");
        button.classList.toggle("is-saved", isSaved);
        button.querySelector(".save-trip-label").textContent = isSaved ? "Saved" : "Save trip";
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
          <article class="card saved-trip-card">
            <div class="saved-trip-heading">
              <span class="saved-trip-star" aria-hidden="true">★</span>
              <div>
                <h2>${escapeHtml(t.label || `${t.origin} → ${t.destination}`)}</h2>
                <p class="muted">${escapeHtml(t.origin)} → ${escapeHtml(t.destination)}</p>
              </div>
            </div>
            <div class="saved-trip-actions">
              <a class="btn btn-primary btn-small"
                 href="${t.route_data ? `journey.html?${escapeHtml(t.route_data)}` : `journey.html?from=${encodeURIComponent(t.origin)}&to=${encodeURIComponent(t.destination)}`}">
                View routes
              </a>
              <details class="saved-trip-edit">
                <summary class="btn btn-secondary btn-small">Edit name</summary>
                <form class="edit-saved-trip-form" data-trip-id="${Number(t.id)}">
                  <label for="trip-label-${Number(t.id)}">Trip name</label>
                  <input id="trip-label-${Number(t.id)}" name="label" maxlength="100"
                         value="${escapeHtml(t.label || "")}" placeholder="e.g. Morning commute" />
                  <button type="submit" class="btn btn-secondary btn-small">Save name</button>
                  <span class="edit-trip-status muted" aria-live="polite"></span>
                </form>
              </details>
              <button type="button" class="btn btn-secondary btn-small remove-btn"
                      data-trip-id="${Number(t.id)}"
                      data-origin="${escapeHtml(t.origin)}" data-destination="${escapeHtml(t.destination)}"
                      data-route-data="${escapeHtml(t.route_data || "")}">
                Remove
              </button>
            </div>
          </article>
        `
        )
        .join("");

      listEl.querySelectorAll(".edit-saved-trip-form").forEach((form) => {
        form.addEventListener("submit", async (event) => {
          event.preventDefault();
          const submit = form.querySelector('button[type="submit"]');
          const status = form.querySelector(".edit-trip-status");
          submit.disabled = true;
          try {
            await MASAR_STORAGE.updateSavedTrip(Number(form.dataset.tripId), form.elements.label.value);
            await renderSaved();
          } catch (error) {
            console.error("Could not update saved trip name.", error);
            status.textContent = "Could not update name. Please try again.";
            submit.disabled = false;
          }
        });
      });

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