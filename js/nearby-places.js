const MASAR_NEARBY_PLACES = (() => {
  const OVERPASS_URL = "https://overpass-api.de/api/interpreter";
  const SEARCH_RADIUS_METERS = 50000;
  const RESULT_LIMIT = 12;
  const categories = [
    {
      id: "restaurant",
      label: "Restaurants",
      icon: "🍽️",
      fallbackName: "Restaurant",
      selector: '["amenity"~"^(restaurant|fast_food|food_court)$"]'
    },
    {
      id: "hotel",
      label: "Hotels",
      icon: "🏨",
      fallbackName: "Hotel",
      selector: '["tourism"~"^(hotel|motel|hostel|guest_house)$"]'
    },
    {
      id: "fuel",
      label: "Gas stations",
      icon: "⛽",
      fallbackName: "Gas station",
      selector: '["amenity"="fuel"]'
    },
    {
      id: "hospital",
      label: "Hospitals",
      icon: "🏥",
      fallbackName: "Hospital",
      selector: '["amenity"="hospital"]'
    },
    {
      id: "atm",
      label: "ATMs",
      icon: "🏧",
      fallbackName: "ATM",
      selector: '["amenity"="atm"]'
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
    const query = `[out:json][timeout:20];(nwr(around:${SEARCH_RADIUS_METERS},${queryLatitude},${queryLongitude})${category.selector};);out center tags;`;
    const response = await fetch(OVERPASS_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8" },
      body: new URLSearchParams({ data: query }),
      signal
    });
    if (!response.ok) {
      throw new Error(`OpenStreetMap nearby search returned HTTP ${response.status}.`);
    }

    const payload = await response.json();
    if (!payload || !Array.isArray(payload.elements)) {
      throw new Error("OpenStreetMap returned an invalid nearby-place response.");
    }

    const seen = new Set();
    return payload.elements
      .map((element) => {
        const point = element.center || element;
        const lat = Number(point.lat);
        const lon = Number(point.lon);
        const tags = element.tags && typeof element.tags === "object" ? element.tags : {};
        const name = String(tags.name || tags.brand || tags.operator || category.fallbackName).trim();
        if (!Number.isFinite(lat) || lat < -90 || lat > 90 ||
            !Number.isFinite(lon) || lon < -180 || lon > 180) return null;

        const distance = distanceKm({ lat: latitude, lon: longitude }, { lat, lon });
        if (distance > SEARCH_RADIUS_METERS / 1000 + 0.1) return null;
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
  }

  return { categories, search, searchRadiusMeters: SEARCH_RADIUS_METERS };
})();
