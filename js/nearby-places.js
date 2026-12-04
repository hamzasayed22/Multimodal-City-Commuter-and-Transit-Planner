const MASAR_NEARBY_PLACES = (() => {
  const NEARBY_API_URL = "user_api/nearby-places.php";
  const SEARCH_RADIUS_METERS = 50000;
  const SEARCH_RADII_METERS = [5000, 15000, SEARCH_RADIUS_METERS];
  const RESULT_LIMIT = 12;
  const categories = [
    {
      id: "restaurant",
      label: "Restaurants",
      icon: "🍽️",
      fallbackName: "Restaurant"
    },
    {
      id: "hotel",
      label: "Hotels",
      icon: "🏨",
      fallbackName: "Hotel"
    },
    {
      id: "fuel",
      label: "Gas stations",
      icon: "⛽",
      fallbackName: "Gas station"
    },
    {
      id: "hospital",
      label: "Hospitals",
      icon: "🏥",
      fallbackName: "Hospital"
    },
    {
      id: "atm",
      label: "ATMs",
      icon: "🏧",
      fallbackName: "ATM"
    }
  ];

  function distanceKm(first, second) {
    const radians = (degrees) => degrees * Math.PI / 180;
    const latitudeDifference = radians(second.lat - first.lat);
    const longitudeDifference = radians(second.lon - first.lon);
    const value = Math.sin(latitudeDifference / 2) ** 2 +
      Math.cos(radians(first.lat)) * Math.cos(radians(second.lat)) *
      Math.sin(longitudeDifference / 2) ** 2;
    return 6371 * 2 * Math.atan2(Math.sqrt(value), Math.sqrt(1 - value));
  }

  async function search(categoryId, center, { signal } = {}) {
    const category = categories.find((item) => item.id === categoryId);
    if (!category) throw new Error("Choose a supported nearby-place category.");

    const latitude = Number(center && center.lat);
    const longitude = Number(center && center.lon);
    if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90 ||
        !Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
      throw new Error("A valid device location is required to search nearby places.");
    }

    const queryLatitude = latitude.toFixed(3);
    const queryLongitude = longitude.toFixed(3);
    let places = [];
    let searchedRadiusMeters = 0;
    for (const radiusMeters of SEARCH_RADII_METERS) {
      try {
        const response = await fetch(NEARBY_API_URL, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            categoryId,
            lat: Number(queryLatitude),
            lon: Number(queryLongitude),
            radiusMeters
          }),
          signal
        });
        let payload;
        try {
          payload = await response.json();
        } catch (_error) {
          throw new Error(`Nearby places API returned invalid JSON (HTTP ${response.status}).`);
        }
        if (!response.ok) {
          throw new Error(payload.error || `Nearby places API returned HTTP ${response.status}.`);
        }
        if (!payload || !Array.isArray(payload.elements)) {
          throw new Error("Nearby places API returned an invalid response.");
        }

        const seen = new Set();
        places = payload.elements
          .map((element) => {
            const point = element.center || element;
            const lat = Number(point.lat);
            const lon = Number(point.lon);
            const tags = element.tags && typeof element.tags === "object" ? element.tags : {};
            const name = String(tags.name || tags.brand || tags.operator || category.fallbackName).trim();
            if (!Number.isFinite(lat) || lat < -90 || lat > 90 ||
                !Number.isFinite(lon) || lon < -180 || lon > 180) return null;

            const distance = distanceKm({ lat: latitude, lon: longitude }, { lat, lon });
            if (distance > radiusMeters / 1000 + 0.1) return null;
            const uniqueKey = `${name.toLowerCase()}|${lat.toFixed(5)}|${lon.toFixed(5)}`;
            if (seen.has(uniqueKey)) return null;
            seen.add(uniqueKey);
            return {
              id: `${element.type || "place"}/${element.id || uniqueKey}`,
              categoryId,
              name,
              lat,
              lon,
              distanceKm: distance
            };
          })
          .filter(Boolean)
          .sort((first, second) => first.distanceKm - second.distanceKm)
          .slice(0, RESULT_LIMIT);
        searchedRadiusMeters = radiusMeters;
        if (places.length >= RESULT_LIMIT || radiusMeters === SEARCH_RADIUS_METERS) {
          return { places, searchedRadiusMeters, complete: true };
        }
      } catch (error) {
        if (error.name === "AbortError" || !searchedRadiusMeters) throw error;
        return {
          places,
          searchedRadiusMeters,
          complete: false,
          errorMessage: error.message || "The wider nearby-place search failed."
        };
      }
    }

    return { places, searchedRadiusMeters, complete: true };
  }

  return { categories, search, searchRadiusMeters: SEARCH_RADIUS_METERS };
})();
