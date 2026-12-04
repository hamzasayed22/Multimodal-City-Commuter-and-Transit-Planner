const MASAR_PLACE_MAP = (() => {
  const CAIRO_CENTER = [30.0444, 31.2357];
  const PRECISE_ACCURACY_METERS = 1000;

  function getPlaceSubtitle(address = {}, placeName = "", fullAddress = "") {
    const street = address.road || address.pedestrian || address.residential || address.highway;
    const district = address.neighbourhood || address.suburb || address.city_district || address.quarter;
    const locality = address.city || address.town || address.village || address.municipality;
    const parts = [street, district || locality]
      .filter((part) => typeof part === "string" && part.trim())
      .map((part) => part.trim())
      .filter((part, index, list) =>
        part.toLowerCase() !== placeName.trim().toLowerCase() &&
        list.findIndex((other) => other.toLowerCase() === part.toLowerCase()) === index
      );
    if (parts.length) return parts.join(" · ");

    return String(fullAddress)
      .split(",")
      .map((part) => part.trim())
      .filter((part) => part && part.toLowerCase() !== placeName.trim().toLowerCase())
      .slice(0, 2)
      .join(" · ");
  }

  function mount({ onOriginSelected } = {}) {
    const mapElement = document.getElementById("place-map");
    const originInput = document.getElementById("origin-input");
    const originSearchButton = document.getElementById("search-origin-btn");
    const locationButton = document.getElementById("use-current-location-btn");
    const originResults = document.getElementById("origin-results");
    const originStatus = document.getElementById("origin-status");
    const input = document.getElementById("destination-input");
    const searchButton = document.getElementById("search-place-btn");
    const status = document.getElementById("place-status");
    const results = document.getElementById("place-results");
    if (!mapElement || !originInput || !originSearchButton || !locationButton || !originResults || !originStatus ||
        !input || !searchButton || !status || !results) return null;

    let destination = null;
    let marker = null;
    let origin = null;
    let originMarker = null;
    let accuracyCircle = null;
    let lastSearchAt = 0;
    let originRequestId = 0;
    let stopLocationTracking = () => {};
    let destinationSearch = null;
    let originSearch = null;
    let map = null;

    function fitPins() {
      if (!map) return;
      const points = [];
      if (destination) points.push([destination.lat, destination.lon]);
      if (origin) points.push([origin.lat, origin.lon]);
      if (points.length > 1) {
        map.fitBounds(L.latLngBounds(points).pad(0.25), { maxZoom: 15 });
      } else if (points.length === 1) {
        map.setView(points[0], 15);
      }
    }

    function setDestination(place) {
      if (destinationSearch) destinationSearch.invalidate();
      const lat = Number(place.lat);
      const lon = Number(place.lon);
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
        destination = null;
        if (map && marker) map.removeLayer(marker);
        marker = null;
        status.textContent = "This destination did not include valid map coordinates. Choose another place.";
        return;
      }
      destination = {
        name: place.name,
        placeName: place.placeName || String(place.name).split(/\s+[—–]\s+/)[0].trim(),
        fullAddress: place.fullAddress || "",
        subtitle: place.subtitle || "",
        lat,
        lon,
        source: place.source || "manual"
      };
      input.value = place.name;
      results.replaceChildren();
      status.textContent = "";
      if (map && marker) map.removeLayer(marker);
      if (map) {
        map.invalidateSize();
        marker = L.marker([destination.lat, destination.lon], { icon: destinationIcon }).addTo(map);
        const popup = document.createElement("span");
        popup.textContent = destination.name;
        marker.bindPopup(popup);
        map.setView([destination.lat, destination.lon], 17, { animate: true });
      }
    }

    function clearDestination({ clearInput = false } = {}) {
      if (destinationSearch) destinationSearch.invalidate();
      destination = null;
      if (map && marker) map.removeLayer(marker);
      marker = null;
      results.replaceChildren();
      if (clearInput) input.value = "";
    }

    function removeOriginMarkers() {
      if (map && originMarker) map.removeLayer(originMarker);
      if (map && accuracyCircle) map.removeLayer(accuracyCircle);
      originMarker = null;
      accuracyCircle = null;
    }

    function clearOrigin({ clearInput = false } = {}) {
      originRequestId += 1;
      stopLocationTracking();
      origin = null;
      removeOriginMarkers();
      originResults.replaceChildren();
      if (clearInput) originInput.value = "";
    }

    function setOrigin(place) {
      if (originSearch) originSearch.invalidate();
      const lat = Number(place.lat);
      const lon = Number(place.lon);
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
        clearOrigin();
        originStatus.textContent = "This starting point did not include valid map coordinates. Choose another place.";
        return;
      }

      clearOrigin();
      origin = {
        name: place.name,
        placeName: place.placeName || String(place.name).split(/\s+[—–]\s+/)[0].trim(),
        fullAddress: place.fullAddress || "",
        subtitle: place.subtitle || "",
        lat,
        lon,
        accuracy: 0,
        source: "manual"
      };
      originInput.value = place.name;
      if (map) {
        originMarker = L.marker([origin.lat, origin.lon], { icon: originIcon, zIndexOffset: 1000 })
          .addTo(map)
          .bindPopup(origin.name);
        fitPins();
      }
      originStatus.textContent = `Starting point selected: ${origin.name}.`;
      if (onOriginSelected) onOriginSelected(origin);
    }

    function attachPlaceSearch({ searchInput, button, searchResults, searchStatus, placeType, onSelect, onEdit }) {
      let revision = 0;
      searchInput.addEventListener("focus", () => searchResults.replaceChildren());
      searchInput.addEventListener("input", () => {
        revision += 1;
        if (onEdit) onEdit(searchInput.value);
      });

      async function searchPlace() {
        const query = searchInput.value.trim();
        if (!query) {
          searchStatus.textContent = `Enter a ${placeType} first.`;
          return;
        }

        button.disabled = true;
        searchResults.replaceChildren();
        searchStatus.textContent = `Searching OpenStreetMap for this ${placeType}…`;
        const requestRevision = revision;
        try {
          const delay = Math.max(0, 1000 - (Date.now() - lastSearchAt));
          if (delay) await new Promise((resolve) => window.setTimeout(resolve, delay));
          lastSearchAt = Date.now();
          const url = new URL("https://nominatim.openstreetmap.org/search");
          const normalizedQuery = query.toLowerCase().replace(/\s+/g, " ").trim();
          const geocoderQuery = ["cs modern", "modern academy", "modern academy for computer science"].includes(normalizedQuery)
            ? "Modern Academy for Computer Science, Cairo, Egypt"
            : query;
          url.search = new URLSearchParams({
            q: geocoderQuery,
            format: "jsonv2",
            countrycodes: "eg",
            viewbox: "31.00,30.25,31.75,29.70",
            bounded: "1",
            addressdetails: "1",
            limit: "8"
          }).toString();
          const response = await fetch(url);
          if (!response.ok) throw new Error(`OpenStreetMap geocoder returned ${response.status}.`);
          const places = await response.json();
          if (requestRevision !== revision || searchInput.value.trim() !== query) {
            searchStatus.textContent = "The search text changed. Search again to choose a place.";
            return;
          }
          if (!Array.isArray(places) || places.length === 0) {
            searchStatus.textContent = `No matching ${placeType}s found. Try a nearby place.`;
            return;
          }

          searchStatus.textContent = `Choose the matching ${placeType}:`;
          places.forEach((place) => {
            const result = document.createElement("button");
            result.type = "button";
            result.className = "place-result";
            const label = place.name
              ? `${place.name} — ${place.display_name}`
              : place.display_name;
            const placeName = place.name || place.display_name.split(",")[0].trim();
            result.textContent = label;
            result.addEventListener("click", (event) => {
              if (window.L) L.DomEvent.stopPropagation(event);
              else event.stopPropagation();
              if (requestRevision !== revision || searchInput.value.trim() !== query) {
                searchResults.replaceChildren();
                searchStatus.textContent = "The search text changed. Search again to choose a place.";
                return;
              }
              onSelect({
                name: label,
                placeName,
                fullAddress: place.display_name,
                subtitle: getPlaceSubtitle(place.address || {}, placeName, place.display_name),
                lat: Number(place.lat),
                lon: Number(place.lon)
              });
            });
            searchResults.appendChild(result);
          });
        } catch (error) {
          console.error(`Could not search OpenStreetMap for the ${placeType}.`, error);
          searchStatus.textContent = `Could not search OpenStreetMap for the ${placeType}. Try again later.`;
        } finally {
          button.disabled = false;
        }
      }

      button.addEventListener("click", searchPlace);
      return {
        invalidate() {
          revision += 1;
          searchResults.replaceChildren();
        },
        searchPlace
      };
    }

    destinationSearch = attachPlaceSearch({
      searchInput: input,
      button: searchButton,
      searchResults: results,
      searchStatus: status,
      placeType: "destination",
      onSelect: setDestination,
      onEdit(value) {
        if (destination && value !== destination.name) {
          destination = null;
          if (map && marker) map.removeLayer(marker);
          marker = null;
        }
      }
    });
    originSearch = attachPlaceSearch({
      searchInput: originInput,
      button: originSearchButton,
      searchResults: originResults,
      searchStatus: originStatus,
      placeType: "starting point",
      onSelect: setOrigin,
      onEdit(value) {
        if (origin && value !== origin.name) {
          clearOrigin();
          originStatus.textContent = "Choose a starting point result or select Use my location.";
        }
      }
    });

    const destinationIcon = window.L ? L.divIcon({
      className: "destination-map-marker",
      html: "<span></span>",
      iconSize: [26, 26],
      iconAnchor: [13, 13]
    }) : null;
    const originIcon = window.L ? L.divIcon({
      className: "current-location-marker",
      html: "<span></span>",
      iconSize: [24, 24],
      iconAnchor: [12, 12]
    }) : null;

    function useCurrentLocation() {
      if (!window.isSecureContext) {
        originStatus.textContent = "Device location requires HTTPS or localhost. Open this site through localhost or a secure connection.";
        return;
      }
      if (!navigator.geolocation) {
        originStatus.textContent = "Device location is unavailable in this browser. Check browser support and location permissions.";
        return;
      }

      clearOrigin({ clearInput: true });
      if (originSearch) originSearch.invalidate();
      const requestId = originRequestId;
      locationButton.disabled = true;
      originStatus.textContent = "Waiting for location permission…";
      let watchId = null;
      let timeoutId = null;
      let bestAccuracy = Infinity;

      function stopWatching() {
        if (watchId !== null) navigator.geolocation.clearWatch(watchId);
        watchId = null;
        if (timeoutId !== null) window.clearTimeout(timeoutId);
        timeoutId = null;
        locationButton.disabled = false;
        if (stopLocationTracking === stopWatching) stopLocationTracking = () => {};
      }

      function showLocationError(error) {
        if (requestId !== originRequestId) return;
        stopWatching();
        if (error.code === 1) {
          originStatus.textContent = "Location permission was denied. Allow location access for this site in your browser settings, then try again.";
        } else if (error.code === 3) {
          originStatus.textContent = origin
            ? `Location is still approximate (±${Math.round(origin.accuracy)} m). Enable precise location on your device and try again.`
            : "Getting your location timed out. Check device location services and try again.";
        } else {
          originStatus.textContent = origin
            ? `Location is still approximate (±${Math.round(origin.accuracy)} m). Enable precise location on your device and try again.`
            : "Your location is unavailable. Check device location services and browser permissions, then try again.";
        }
      }

      function updateLocation(position) {
        if (requestId !== originRequestId) return;
        const accuracy = position.coords.accuracy;
        const lat = position.coords.latitude;
        const lon = position.coords.longitude;
        if (!Number.isFinite(accuracy) || !Number.isFinite(lat) || !Number.isFinite(lon) || accuracy >= bestAccuracy) return;
        bestAccuracy = accuracy;
        origin = {
          name: "Current location",
          lat,
          lon,
          accuracy,
          source: "gps"
        };
        originInput.value = origin.name;
        removeOriginMarkers();
        if (map) {
          originMarker = L.marker([origin.lat, origin.lon], {
            icon: originIcon,
            zIndexOffset: 1000
          }).addTo(map);
          originMarker.bindPopup("Your current location");
          accuracyCircle = L.circle([origin.lat, origin.lon], {
            radius: origin.accuracy,
            className: "location-accuracy-circle",
            weight: 1
          }).addTo(map);
          fitPins();
        }
        if (onOriginSelected) onOriginSelected(origin);

        if (accuracy <= PRECISE_ACCURACY_METERS) {
          stopWatching();
          originStatus.textContent = `Your current location is pinned (GPS accuracy ±${Math.round(accuracy)} m).`;
        } else {
          originStatus.textContent =
            `Location estimate is too approximate (±${Math.round(accuracy)} m). Waiting for a more precise fix…`;
        }
      }

      stopLocationTracking = stopWatching;
      try {
        watchId = navigator.geolocation.watchPosition(updateLocation, showLocationError, {
          enableHighAccuracy: true,
          timeout: 30000,
          maximumAge: 0
        });
        timeoutId = window.setTimeout(() => {
          if (requestId !== originRequestId) return;
          const accuracy = origin && Math.round(origin.accuracy);
          stopWatching();
          originStatus.textContent = accuracy
            ? `Location is still approximate (±${accuracy} m). Enable precise location on your device and try again.`
            : "Getting your location timed out. Check device location services and try again.";
        }, 20000);
      } catch (error) {
        stopWatching();
        console.error("Could not start device location tracking.", error);
        originStatus.textContent = "Could not start device location. Check browser permissions and device location settings.";
      }
    }

    locationButton.addEventListener("click", useCurrentLocation);

    if (!window.L) {
      status.textContent = "The destination map could not load, but place search is still available.";
      originStatus.textContent = "";
      return {
        getDestination: () => destination,
        getOrigin: () => origin,
        clearDestination,
        clearOrigin,
        setDestination,
        setOrigin,
        searchPlace: destinationSearch.searchPlace,
        searchOrigin: originSearch.searchPlace
      };
    }

    map = L.map(mapElement).setView(CAIRO_CENTER, 11);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      className: "gps-dark-tiles",
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
    }).addTo(map);
    map.on("click", (event) => {
      const { lat, lng } = event.latlng;
      setDestination({
        name: `Map pin (${lat.toFixed(5)}, ${lng.toFixed(5)})`,
        lat,
        lon: lng
      });
    });

    return {
      getDestination: () => destination && input.value === destination.name ? destination : null,
      getOrigin: () => origin,
      clearDestination,
      clearOrigin,
      setDestination,
      setOrigin,
      searchPlace: destinationSearch.searchPlace,
      searchOrigin: originSearch.searchPlace
    };
  }

  return { mount };
})();
