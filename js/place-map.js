const MASAR_PLACE_MAP = (() => {
  const CAIRO_CENTER = [30.0444, 31.2357];

  function mount({ onOriginSelected } = {}) {
    const mapElement = document.getElementById("place-map");
    const input = document.getElementById("destination-input");
    const searchButton = document.getElementById("search-place-btn");
    const status = document.getElementById("place-status");
    const results = document.getElementById("place-results");
    const searchControlElement = document.getElementById("destination-search-control");
    if (!mapElement || !input || !searchButton || !status || !results || !searchControlElement) return null;

    let destination = null;
    let marker = null;
    let origin = null;
    let originMarker = null;
    let accuracyCircle = null;
    let lastSearchAt = 0;
    let map = null;

    function fitPins() {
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
      destination = {
        name: place.name,
        lat: Number(place.lat),
        lon: Number(place.lon)
      };
      input.value = place.name;
      results.replaceChildren();
      status.textContent = `Destination selected: ${place.name}.`;
      if (map && marker) map.removeLayer(marker);
      if (map) {
        marker = L.marker([destination.lat, destination.lon], { icon: destinationIcon }).addTo(map);
        const popup = document.createElement("span");
        popup.textContent = destination.name;
        marker.bindPopup(popup);
        fitPins();
      }
    }

    if (!window.L) {
      searchControlElement.hidden = false;
      status.textContent = "The destination map could not load. Search for a transit stop instead.";
      searchButton.disabled = true;
      return {
        getDestination: () => destination,
        getOrigin: () => origin,
        setDestination(place) {
          destination = {
            name: place.name,
            lat: Number(place.lat),
            lon: Number(place.lon)
          };
          input.value = place.name;
          status.textContent = `Destination selected: ${place.name}.`;
        },
        searchPlace: async () => {}
      };
    }

    const destinationIcon = L.divIcon({
      className: "destination-map-marker",
      html: "<span></span>",
      iconSize: [26, 26],
      iconAnchor: [13, 13]
    });
    map = L.map(mapElement).setView(CAIRO_CENTER, 11);
    const searchControl = L.control({ position: "topleft" });
    searchControl.onAdd = () => {
      searchControlElement.hidden = false;
      L.DomEvent.disableClickPropagation(searchControlElement);
      L.DomEvent.disableScrollPropagation(searchControlElement);
      return searchControlElement;
    };
    searchControl.addTo(map);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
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

    const locationControl = L.control({ position: "topright" });
    locationControl.onAdd = () => {
      const container = L.DomUtil.create("div", "leaflet-bar location-map-control");
      const button = L.DomUtil.create("button", "location-map-button", container);
      button.type = "button";
      button.title = "Use my current location";
      button.setAttribute("aria-label", "Use my current location");
      button.textContent = "◎ Use my location";
      L.DomEvent.disableClickPropagation(container);
      L.DomEvent.on(button, "click", () => {
        if (!navigator.geolocation) {
          status.textContent = "This browser does not support device location.";
          return;
        }

        button.disabled = true;
        status.textContent = "Waiting for location permission…";
        navigator.geolocation.getCurrentPosition((position) => {
          origin = {
            lat: position.coords.latitude,
            lon: position.coords.longitude,
            accuracy: position.coords.accuracy
          };
          if (originMarker) map.removeLayer(originMarker);
          if (accuracyCircle) map.removeLayer(accuracyCircle);
          const currentIcon = L.divIcon({
            className: "current-location-marker",
            html: '<span></span>',
            iconSize: [24, 24],
            iconAnchor: [12, 12]
          });
          originMarker = L.marker([origin.lat, origin.lon], {
            icon: currentIcon,
            zIndexOffset: 1000
          }).addTo(map);
          originMarker.bindPopup("Your current location");
          accuracyCircle = L.circle([origin.lat, origin.lon], {
            radius: origin.accuracy,
            className: "location-accuracy-circle",
            weight: 1
          }).addTo(map);
          fitPins();
          status.textContent =
            `Your current location is pinned on the map (GPS accuracy ±${Math.round(origin.accuracy)} m).`;
          if (onOriginSelected) onOriginSelected(origin);
          button.disabled = false;
        }, (error) => {
          status.textContent = error.code === error.PERMISSION_DENIED
            ? "Location permission was denied. Allow location access and try again."
            : "Could not read your location. Check device location settings and try again.";
          button.disabled = false;
        }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 30000 });
      });
      return container;
    };
    locationControl.addTo(map);

    input.addEventListener("input", () => {
      if (destination && input.value !== destination.name) destination = null;
      if (!destination && marker) {
        map.removeLayer(marker);
        marker = null;
      }
    });

    async function searchPlace() {
      const query = input.value.trim();
      if (!query) {
        status.textContent = "Enter a place name or address first.";
        return;
      }

      searchButton.disabled = true;
      results.replaceChildren();
      status.textContent = "Searching OpenStreetMap for this destination…";
      try {
        const delay = Math.max(0, 1000 - (Date.now() - lastSearchAt));
        if (delay) await new Promise((resolve) => window.setTimeout(resolve, delay));
        lastSearchAt = Date.now();
        const url = new URL("https://nominatim.openstreetmap.org/search");
        url.search = new URLSearchParams({
          q: query,
          format: "jsonv2",
          countrycodes: "eg",
          limit: "5"
        }).toString();
        const response = await fetch(url);
        if (!response.ok) throw new Error(`OpenStreetMap geocoder returned ${response.status}.`);
        const places = await response.json();
        if (!Array.isArray(places) || places.length === 0) {
          status.textContent = "No matching places found. Try a nearby landmark or transit stop.";
          return;
        }

        status.textContent = "Choose the matching destination:";
        places.forEach((place) => {
          const button = document.createElement("button");
          button.type = "button";
          button.className = "place-result";
          button.textContent = place.display_name;
          button.addEventListener("click", () => setDestination({
            name: place.display_name,
            lat: place.lat,
            lon: place.lon
          }));
          results.appendChild(button);
        });
      } catch (error) {
        console.error("Could not search OpenStreetMap for the destination.", error);
        status.textContent = "Could not search OpenStreetMap right now. Choose a transit stop or try again later.";
      } finally {
        searchButton.disabled = false;
      }
    }

    searchButton.addEventListener("click", searchPlace);
    return {
      getDestination() {
        return destination && input.value === destination.name ? destination : null;
      },
      getOrigin() {
        return origin;
      },
      setDestination,
      searchPlace
    };
  }

  return { mount };
})();
