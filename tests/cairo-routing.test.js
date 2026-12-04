const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const context = vm.createContext({ console });
context.URLSearchParams = URLSearchParams;
for (const file of ["js/cairo-metro-data.js", "js/cairo-bus-data.js", "js/cairo-map.js", "js/nearby-places.js"]) {
  const source = fs.readFileSync(path.join(__dirname, "..", file), "utf8");
  vm.runInContext(source, context, { filename: file });
}

const map = vm.runInContext("MASAR_CAIRO_MAP", context);
const metroData = vm.runInContext("CAIRO_METRO_DATA", context);
const busData = vm.runInContext("CAIRO_BUS_DATA", context);
const nearbyPlaces = vm.runInContext("MASAR_NEARBY_PLACES", context);

test("nearby-place search requests and enforces a 50 km radius", async () => {
  let requestBody;
  context.fetch = async (_url, options) => {
    requestBody = JSON.parse(options.body);
    return {
      ok: true,
      json: async () => ({
        elements: [
          { type: "node", id: 1, lat: 0.44, lon: 0, tags: { name: "Within range" } },
          { type: "node", id: 2, lat: 0.46, lon: 0, tags: { name: "Outside range" } }
        ]
      })
    };
  };

  const result = await nearbyPlaces.search("restaurant", { lat: 0, lon: 0 });

  assert.equal(nearbyPlaces.searchRadiusMeters, 50000);
  assert.equal(requestBody.radiusMeters, 50000);
  assert.equal(requestBody.categoryId, "restaurant");
  assert.deepEqual(result.places.map((place) => place.name), ["Within range"]);
  assert.equal(result.complete, true);
});

test("nearby-place search returns local results and reports a failed wider search", async () => {
  const queries = [];
  context.fetch = async (_url, options) => {
    const request = JSON.parse(options.body);
    queries.push(request.radiusMeters);
    if (request.radiusMeters === 50000) {
      return {
        ok: false,
        status: 502,
        json: async () => ({ error: "OpenStreetMap nearby search is temporarily unavailable." })
      };
    }
    return {
      ok: true,
      json: async () => ({
        elements: [
          { type: "node", id: 1, lat: 30.01, lon: 31.2, tags: { name: "Nearby restaurant" } }
        ]
      })
    };
  };

  const result = await nearbyPlaces.search("restaurant", { lat: 30, lon: 31.2 });

  assert.equal(queries.length, 3);
  assert.deepEqual(result.places.map((place) => place.name), ["Nearby restaurant"]);
  assert.equal(result.searchedRadiusMeters, 15000);
  assert.equal(result.complete, false);
  assert.match(result.errorMessage, /temporarily unavailable/);
});

test("nearby access stops stay within the walking limit and candidate cap", () => {
  const options = map.nearestTransitStops(30.0444, 31.2357, "metro");
  assert.ok(options.length > 0);
  assert.ok(options.length <= 12);
  for (let index = 0; index < options.length; index += 1) {
    assert.ok(options[index].distanceKm <= 2.5);
    if (index > 0) {
      assert.ok(options[index - 1].distanceKm <= options[index].distanceKm);
    }
  }
  assert.equal(map.nearestTransitStops(0, 0, "metro").length, 0);
});

test("multi-stop search includes access walks and is no slower than fixed endpoints", () => {
  const line = metroData.lines.find((item) => item.stationIds.length >= 4);
  const fromId = line.stationIds[0];
  const toId = line.stationIds[line.stationIds.length - 1];
  const fromOptions = [
    { id: fromId, walkingKm: 0.8 },
    { id: line.stationIds[1], walkingKm: 0.1 }
  ];
  const toOptions = [
    { id: toId, walkingKm: 0.6 },
    { id: line.stationIds[line.stationIds.length - 2], walkingKm: 0.05 }
  ];

  const fixed = map.planTransitJourney([fromOptions[0]], [toOptions[0]], "metro", "fastest");
  const optimized = map.planTransitJourney(fromOptions, toOptions, "metro", "fastest");

  assert.ok(fixed);
  assert.ok(optimized);
  assert.ok(optimized.estimatedMinutes <= fixed.estimatedMinutes);
  assert.ok(optimized.estimatedMinutes >=
    ((optimized.originWalkingKm + optimized.destinationWalkingKm) / 4.5) * 60);
  assert.ok(optimized.walkingKm >= optimized.originWalkingKm + optimized.destinationWalkingKm);
  assert.ok(optimized.startStopId);
  assert.ok(optimized.endStopId);
});

test("single-stop route calls remain supported", () => {
  const line = metroData.lines.find((item) => item.stationIds.length >= 2);
  const route = map.planTransitJourney(
    line.stationIds[0],
    line.stationIds[line.stationIds.length - 1],
    "metro",
    "fastest"
  );
  assert.ok(route);
  assert.equal(route.originWalkingKm, 0);
  assert.equal(route.destinationWalkingKm, 0);
});

test("bus journey legs retain ordered stop IDs for road-path rendering", () => {
  const knownStops = new Set(busData.stops.map((stop) => stop.id));
  const pattern = busData.patterns.find((item) =>
    !item.approximate &&
    item.stopIds.length >= 3 &&
    item.stopIds.every((stopId) => knownStops.has(`BUS_${stopId}`))
  );
  assert.ok(pattern);

  const fromId = `BUS_${pattern.stopIds[0]}`;
  const toId = `BUS_${pattern.stopIds[pattern.stopIds.length - 1]}`;
  const journey = map.planTransitJourney(fromId, toId, "bus", "fastest");
  assert.ok(journey);

  const busLegs = journey.legs.filter((leg) => leg.kind === "ride" && leg.mode === "bus");
  assert.ok(busLegs.length > 0);
  for (const leg of busLegs) {
    assert.equal(leg.stopIds[0], leg.fromId);
    assert.equal(leg.stopIds[leg.stopIds.length - 1], leg.toId);
    assert.equal(leg.stopIds.length, leg.stops + 1);
  }
});

test("Metro line labels use the ordered terminal station names", () => {
  const line = metroData.lines.find((item) => item.id === "M1");
  assert.equal(map.getLineLabel(line), "M1 · Helwan ↔ New El-Marg");
});

test("City Center branch is drawn separately to the right of the main LRT trunk", () => {
  const elements = new Map();
  ["cairo-map", "metro-legend", "map-status", "map-zoom-in", "map-zoom-out", "map-reset"]
    .forEach((id) => elements.set(id, {
      addEventListener() {},
      setAttribute() {},
      innerHTML: "",
      textContent: ""
    }));
  const renderContext = vm.createContext({
    console,
    document: { getElementById: (id) => elements.get(id) }
  });
  for (const file of ["js/cairo-metro-data.js", "js/cairo-bus-data.js", "js/cairo-map.js"]) {
    const source = fs.readFileSync(path.join(__dirname, "..", file), "utf8");
    vm.runInContext(source, renderContext, { filename: file });
  }
  vm.runInContext("MASAR_CAIRO_MAP.mount()", renderContext);
  const svgMarkup = elements.get("cairo-map").innerHTML;
  const metroLines = [...svgMarkup.matchAll(/<polyline class="metro-line(?:\s[^"]*)?" points="([^"]+)"/g)];
  const linePoints = metroLines.map((match) =>
    match[1].split(" ").map((pair) => pair.split(",").map(Number))
  );
  const branchPoints = linePoints[4];

  assert.deepEqual(branchPoints, [
    [1230.7, 290], [1281.5, 290], [1281.5, 227.8], [1281.5, 165.7], [1315.4, 114.8], [1349.3, 69.6]
  ]);
  assert.match(svgMarkup, /class="station-dot"[^>]*r="5"/, "larger layout should preserve station marker size");
  assert.deepEqual(linePoints[0][18], linePoints[1][9], "Sadat should connect Metro Lines 1 and 2");
  assert.deepEqual(linePoints[0][19], linePoints[2][11], "Nasser should connect Metro Lines 1 and 3");
  assert.deepEqual(linePoints[1][5], linePoints[2][0], "Cairo University should connect Metro Lines 2 and 3");
  assert.deepEqual(linePoints[1][11], linePoints[2][12], "Attaba should connect Metro Lines 2 and 3");
  assert.deepEqual(linePoints[2][30], linePoints[3][0], "Adly Mansour should connect Metro Line 3 and the LRT");
  assert.ok(branchPoints[1][0] > branchPoints[0][0], "branch should leave Badr to the right");
  assert.ok(branchPoints[2][0] > 1150, "branch stations should not overlap the main trunk");

  const journey = map.planJourney("M3_adly_mansour", "LRT_city_center");
  assert.ok(journey);
  assert.deepEqual(Array.from(journey.stationIds).slice(-6), [
    "LRT_badr",
    "LRT_industrial_park",
    "LRT_knowledge_city",
    "LRT_west_ramadan",
    "LRT_tenth_ramadan",
    "LRT_city_center"
  ]);
});

test("Metro map reveals only route or searched-line station names", () => {
  const elements = new Map();
  ["cairo-map", "metro-legend", "map-status", "map-zoom-in", "map-zoom-out", "map-reset"]
    .forEach((id) => elements.set(id, {
      addEventListener() {},
      setAttribute(name, value) { this[name] = value; },
      innerHTML: "",
      textContent: ""
    }));
  const renderContext = vm.createContext({
    console,
    document: { getElementById: (id) => elements.get(id) }
  });
  for (const file of ["js/cairo-metro-data.js", "js/cairo-bus-data.js", "js/cairo-map.js"]) {
    const source = fs.readFileSync(path.join(__dirname, "..", file), "utf8");
    vm.runInContext(source, renderContext, { filename: file });
  }
  const routeMap = vm.runInContext("MASAR_CAIRO_MAP", renderContext);
  const start = metroData.lines.find((line) => line.id === "M1").stationIds[0];
  const startStation = metroData.stations.find((station) => station.id === start);
  const end = metroData.lines.find((line) => line.id === "M2").stationIds.slice(-1)[0];
  const journey = routeMap.planJourney(start, end);
  const mounted = routeMap.mount();
  const initialMarkup = elements.get("cairo-map").innerHTML;
  const metroMapHtml = fs.readFileSync(path.join(__dirname, "..", "metro-map.html"), "utf8");
  assert.equal((initialMarkup.match(/class="station-label(?:\s[^"]*)?"/g) || []).length, metroData.stations.length);
  assert.equal((initialMarkup.match(/class="station-name-label"/g) || []).length, metroData.stations.length);
  assert.match(initialMarkup, /class="station-name-label">El-Mounib<\/tspan>/);
  assert.doesNotMatch(initialMarkup, /<title>/);
  assert.doesNotMatch(initialMarkup, /[\u0600-\u06FF]/, "default station names should be English");
  assert.doesNotMatch(initialMarkup, /class="metro-ring-road"/);
  assert.equal((initialMarkup.match(/class="station-line-label"/g) || []).length, 0);
  const defaultFontSize = Number(initialMarkup.match(/<text class="station-label[^"]*"[\s\S]*?style="font-size:([\d.]+)px;/)[1]);
  assert.ok(defaultFontSize < 14, "default station names should be small enough to fit the layout");
  assert.match(initialMarkup, /class="metro-line line-m1"/);
  assert.match(initialMarkup, /class="metro-line line-m2"/);
  assert.match(initialMarkup, /class="metro-line line-m3"/);
  assert.match(initialMarkup, /class="metro-line line-lrt"/);
  assert.match(initialMarkup, /class="metro-line line-lrt_city"/);
  for (const lineId of ["m1", "m2", "m3", "lrt"]) {
    assert.match(metroMapHtml, new RegExp(`metro-line-key-icon line-${lineId}`));
  }

  mounted.showJourney(journey);

  let svgMarkup = elements.get("cairo-map").innerHTML;
  assert.match(svgMarkup, /class="metro-route-highlight(?:\s[^"]*)?"/);
  assert.equal((svgMarkup.match(/class="metro-line"/g) || []).length, 0);
  assert.equal((svgMarkup.match(/class="station-dot"/g) || []).length, journey.stationIds.length);
  assert.equal((svgMarkup.match(/class="station-label(?:\s[^"]*)?"/g) || []).length, journey.stationIds.length);
  assert.equal((svgMarkup.match(/class="station-name-label"/g) || []).length, journey.stationIds.length);
  const routeFontSize = Number(svgMarkup.match(/<text class="station-label[^"]*"[\s\S]*?style="font-size:([\d.]+)px;/)[1]);
  assert.ok(routeFontSize > 20, "long routes should use larger map-space labels");
  assert.ok(routeFontSize < 27, "station names should use the reduced font size");
  const transferId = journey.segments[0].toId;
  const transferMarkup = svgMarkup.match(
    new RegExp(`<g class="map-station[^"]*" data-station-id="${transferId}"[\\s\\S]*?<\\/g>`)
  )[0];
  assert.match(transferMarkup, /class="station-line-label"[^>]*>M2<\/tspan>/);
  assert.doesNotMatch(transferMarkup, /class="station-line-label"[^>]*>M1<\/tspan>/);
  const startMarkup = svgMarkup.match(
    new RegExp(`<g class="map-station[^"]*" data-station-id="${start}"[\\s\\S]*?<\\/g>`)
  )[0];
  assert.match(startMarkup, /class="station-line-label"[^>]*>M1<\/tspan>/);
  assert.doesNotMatch(startMarkup, /class="station-line-label"[^>]*>M2<\/tspan>/);
  assert.ok(startMarkup.includes(`<tspan class="station-name-label">${startStation.name}</tspan>`));
  assert.doesNotMatch(svgMarkup, /<title>/);
  assert.doesNotMatch(svgMarkup, /[\u0600-\u06FF]/, "route station names should be English");
  for (const segment of journey.segments) {
    assert.ok(svgMarkup.includes(`class="metro-route-highlight line-${segment.lineId.toLowerCase()}"`));
  }
  assert.equal((svgMarkup.match(/class="station-line-label"/g) || []).length, journey.segments.length);
  const transferLineFontSize = Number(transferMarkup.match(/class="station-line-label" style="font-size:([\d.]+)px/)[1]);
  const transferStationFontSize = Number(transferMarkup.match(/class="station-label[^"]*"[^>]*style="font-size:([\d.]+)px/)[1]);
  assert.ok(transferLineFontSize > transferStationFontSize);

  mounted.showStationLines(start);
  svgMarkup = elements.get("cairo-map").innerHTML;
  assert.equal((svgMarkup.match(/class="metro-line(?:\s[^"]*)?"/g) || []).length, 1);
  assert.match(svgMarkup, /class="metro-line line-m1 is-line-highlight"/);
  assert.match(svgMarkup, /is-search-result/);
  assert.equal((svgMarkup.match(/class="station-dot"/g) || []).length,
    metroData.lines.find((line) => line.id === "M1").stationIds.length);
  assert.equal((svgMarkup.match(/class="station-label(?:\s[^"]*)?"/g) || []).length,
    metroData.lines.find((line) => line.id === "M1").stationIds.length);
  assert.equal((svgMarkup.match(/class="station-name-label"/g) || []).length,
    metroData.lines.find((line) => line.id === "M1").stationIds.length);
  assert.equal((svgMarkup.match(/class="station-line-label"/g) || []).length, 1);
  const searchLineStartMarkup = svgMarkup.match(
    new RegExp(`<g class="map-station[^"]*" data-station-id="${start}"[\\s\\S]*?<\\/g>`)
  )[0];
  assert.match(searchLineStartMarkup, /class="station-line-label"[^>]*>M1<\/tspan>/);
  assert.ok(searchLineStartMarkup.includes(`<tspan class="station-name-label">${startStation.name}</tspan>`));
  assert.doesNotMatch(svgMarkup, /<title>/);
  assert.doesNotMatch(svgMarkup, /[\u0600-\u06FF]/, "searched station names should be English");
  const lineFontSize = Number(svgMarkup.match(/<text class="station-label[^"]*"[\s\S]*?style="font-size:([\d.]+)px;/)[1]);
  assert.ok(lineFontSize > 20, "long searched lines should use larger map-space labels");
  assert.ok(lineFontSize < 27, "searched station names should use the reduced font size");

  mounted.reset();
  svgMarkup = elements.get("cairo-map").innerHTML;
  assert.equal((svgMarkup.match(/class="station-label(?:\s[^"]*)?"/g) || []).length, metroData.stations.length);
  assert.equal((svgMarkup.match(/class="station-name-label"/g) || []).length, metroData.stations.length);
  assert.doesNotMatch(svgMarkup, /class="metro-ring-road"/);
  assert.doesNotMatch(svgMarkup, /class="metro-route-highlight(?:\s[^"]*)?"/);
  assert.equal((svgMarkup.match(/class="station-dot"/g) || []).length, metroData.stations.length);

  mounted.showStationLines("LRT_new_heliopolis");
  const viewBox = elements.get("cairo-map").viewBox.split(" ").map(Number);
  assert.ok(viewBox[0] + viewBox[2] / 2 > 1000, "LRT focus should center on the extension");
  assert.match(elements.get("cairo-map").innerHTML, /class="station-line-label"[^>]*>LRT<\/tspan>/);
});

test("Metro map can zoom in and out from its default view", () => {
  const elements = new Map();
  ["cairo-map", "map-status", "map-zoom-in", "map-zoom-out"]
    .forEach((id) => elements.set(id, {
      addEventListener() {},
      setAttribute(name, value) { this[name] = value; },
      innerHTML: "",
      textContent: ""
    }));
  const renderContext = vm.createContext({
    console,
    document: { getElementById: (id) => elements.get(id) }
  });
  for (const file of ["js/cairo-metro-data.js", "js/cairo-bus-data.js", "js/cairo-map.js"]) {
    const source = fs.readFileSync(path.join(__dirname, "..", file), "utf8");
    vm.runInContext(source, renderContext, { filename: file });
  }

  const mounted = vm.runInContext("MASAR_CAIRO_MAP.mount()", renderContext);
  const initialViewBox = elements.get("cairo-map").viewBox.split(" ").map(Number);
  mounted.zoomIn();
  const zoomedInViewBox = elements.get("cairo-map").viewBox.split(" ").map(Number);
  assert.ok(zoomedInViewBox[2] < initialViewBox[2]);
  mounted.zoomOut();
  const zoomedOutViewBox = elements.get("cairo-map").viewBox.split(" ").map(Number);
  assert.ok(Math.abs(zoomedOutViewBox[2] - initialViewBox[2]) < 0.001);
});

test("manual starting points remain selected without Leaflet map support", () => {
  const elements = new Map();
  const inputIds = ["origin-input", "destination-input"];
  inputIds.forEach((id) => elements.set(id, { value: "", addEventListener() {} }));
  elements.set("use-current-location-btn", { addEventListener() {} });
  ["origin-results", "place-results"].forEach((id) => elements.set(id, { replaceChildren() {} }));
  ["origin-status", "place-status"].forEach((id) => elements.set(id, { textContent: "" }));
  elements.set("place-map", {});
  const selectedOrigins = [];
  const originContext = vm.createContext({
    console,
    document: { getElementById: (id) => elements.get(id) },
    window: {}
  });
  const source = fs.readFileSync(path.join(__dirname, "..", "js", "place-map.js"), "utf8");
  vm.runInContext(source, originContext, { filename: "js/place-map.js" });
  const picker = vm.runInContext("MASAR_PLACE_MAP", originContext).mount({
    onOriginSelected: (origin) => selectedOrigins.push(origin)
  });

  picker.setOrigin({ name: "Cairo Tower", lat: 30.045, lon: 31.224 });

  assert.equal(picker.getOrigin().name, "Cairo Tower");
  assert.equal(picker.getOrigin().source, "manual");
  assert.equal(elements.get("origin-input").value, "Cairo Tower");
  assert.equal(selectedOrigins.length, 1);
});

test("Enter searches both origin and destination fields without submitting the form", async () => {
  const elements = new Map();
  const inputs = new Map();
  ["origin-input", "destination-input"].forEach((id) => {
    const input = {
      value: id === "origin-input" ? "Cairo Tower" : "Egyptian Museum",
      listeners: {},
      addEventListener(type, callback) { this.listeners[type] = callback; }
    };
    inputs.set(id, input);
    elements.set(id, input);
  });
  const resultLists = new Map();
  ["origin-results", "place-results"].forEach((id) => {
    const list = {
      children: [],
      replaceChildren() { this.children = []; },
      appendChild(child) { this.children.push(child); }
    };
    resultLists.set(id, list);
    elements.set(id, list);
  });
  ["origin-status", "place-status"].forEach((id) => elements.set(id, { textContent: "" }));
  elements.set("use-current-location-btn", { addEventListener() {} });
  elements.set("place-map", {});
  const searchedUrls = [];
  const originContext = vm.createContext({
    console,
    URL,
    URLSearchParams,
    fetch: async (url) => {
      searchedUrls.push(String(url));
      return {
        ok: true,
        async json() {
          return [{
            name: "Cairo Tower",
            display_name: "Cairo Tower, Cairo, Egypt",
            lat: "30.045",
            lon: "31.224",
            address: {}
          }];
        }
      };
    },
    document: {
      getElementById: (id) => elements.get(id),
      createElement: () => ({ addEventListener() {} })
    },
    window: { setTimeout: (callback) => { callback(); return 1; } }
  });
  const source = fs.readFileSync(path.join(__dirname, "..", "js", "place-map.js"), "utf8");
  vm.runInContext(source, originContext, { filename: "js/place-map.js" });
  const picker = vm.runInContext("MASAR_PLACE_MAP", originContext).mount();
  assert.ok(picker);

  for (const id of ["origin-input", "destination-input"]) {
    let prevented = false;
    await inputs.get(id).listeners.keydown({
      key: "Enter",
      preventDefault() { prevented = true; }
    });
    assert.equal(prevented, true);
  }

  assert.equal(searchedUrls.length, 2);
  assert.match(searchedUrls[0], /q=Cairo\+Tower/);
  assert.match(searchedUrls[1], /q=Egyptian\+Museum/);
  assert.equal(resultLists.get("origin-results").children.length, 1);
  assert.equal(resultLists.get("place-results").children.length, 1);
});

test("GPS selection fills the starting-point field with Current location", () => {
  const elements = new Map();
  ["origin-input", "destination-input"].forEach((id) =>
    elements.set(id, { value: "", addEventListener() {} }));
  ["origin-results", "place-results"].forEach((id) =>
    elements.set(id, { replaceChildren() {} }));
  ["origin-status", "place-status"].forEach((id) =>
    elements.set(id, { textContent: "" }));
  let onLocation;
  const locationButton = {
    disabled: false,
    addEventListener: (type, callback) => { if (type === "click") onLocation = callback; }
  };
  elements.set("use-current-location-btn", locationButton);
  elements.set("place-map", {});
  const originContext = vm.createContext({
    console,
    document: { getElementById: (id) => elements.get(id) },
    window: { isSecureContext: true, setTimeout: () => 1, clearTimeout() {} },
    navigator: {
      geolocation: {
        watchPosition(success) {
          originContext.locationSuccess = success;
          return 42;
        },
        clearWatch(id) { assert.equal(id, 42); }
      }
    }
  });
  const source = fs.readFileSync(path.join(__dirname, "..", "js", "place-map.js"), "utf8");
  vm.runInContext(source, originContext, { filename: "js/place-map.js" });
  const picker = vm.runInContext("MASAR_PLACE_MAP", originContext).mount();

  onLocation();
  originContext.locationSuccess({ coords: { accuracy: 80, latitude: 30.04, longitude: 31.23 } });

  assert.equal(picker.getOrigin().source, "gps");
  assert.equal(elements.get("origin-input").value, "Current location");
});

test("nearby searches can request a one-shot device location", async () => {
  const elements = new Map();
  ["origin-input", "destination-input"].forEach((id) =>
    elements.set(id, { value: "", addEventListener() {} }));
  ["origin-results", "place-results"].forEach((id) =>
    elements.set(id, { replaceChildren() {} }));
  ["origin-status", "place-status"].forEach((id) =>
    elements.set(id, { textContent: "" }));
  elements.set("use-current-location-btn", { addEventListener() {} });
  elements.set("place-map", {});
  let onPosition;
  const locationOptions = {};
  const locationContext = vm.createContext({
    console,
    document: { getElementById: (id) => elements.get(id) },
    window: { isSecureContext: true },
    navigator: {
      geolocation: {
        getCurrentPosition(success, _error, options) {
          onPosition = success;
          Object.assign(locationOptions, options);
        }
      }
    }
  });
  const source = fs.readFileSync(path.join(__dirname, "..", "js", "place-map.js"), "utf8");
  vm.runInContext(source, locationContext, { filename: "js/place-map.js" });
  const picker = vm.runInContext("MASAR_PLACE_MAP", locationContext).mount();

  const locationPromise = picker.getDeviceLocation();
  onPosition({ coords: { latitude: 30.04, longitude: 31.23, accuracy: 80 } });
  const location = await locationPromise;

  assert.equal(location.lat, 30.04);
  assert.equal(location.lon, 31.23);
  assert.equal(location.accuracy, 80);
  assert.equal(locationOptions.enableHighAccuracy, true);
});

test("nearby place categories call the same-origin API and return the closest valid places", async () => {
  let requestUrl = "";
  let requestBody = "";
  const nearbyContext = vm.createContext({
    URLSearchParams,
    fetch: async (url, options) => {
      requestUrl = url;
      requestBody = JSON.parse(options.body);
      return {
        ok: true,
        async json() {
          return {
            elements: [
              { type: "node", id: 3, lat: 30.8, lon: 31.2, tags: { name: "Outside radius" } },
              { type: "node", id: 2, lat: 30.002, lon: 31.2, tags: { name: "Second" } },
              { type: "way", id: 4, center: { lat: 30.001, lon: 31.2 }, tags: { name: "Nearest" } },
              { type: "node", id: 5, lat: 30.003, lon: 31.2, tags: {} },
              { type: "node", id: 6, tags: { name: "Missing coordinates" } }
            ]
          };
        }
      };
    }
  });
  const nearbySource = fs.readFileSync(path.join(__dirname, "..", "js", "nearby-places.js"), "utf8");
  vm.runInContext(nearbySource, nearbyContext, { filename: "js/nearby-places.js" });
  const nearbyPlaces = vm.runInContext("MASAR_NEARBY_PLACES", nearbyContext);

  assert.deepEqual(
    Array.from(nearbyPlaces.categories, (category) => category.id),
    ["restaurant", "hotel", "fuel", "hospital", "atm"]
  );
  const results = await nearbyPlaces.search("restaurant", { lat: 30.0004, lon: 31.2 });

  assert.equal(requestUrl, "user_api/nearby-places.php");
  assert.equal(requestBody.radiusMeters, 50000);
  assert.equal(requestBody.lat, 30);
  assert.equal(requestBody.lon, 31.2);
  assert.equal(requestBody.categoryId, "restaurant");
  assert.deepEqual(Array.from(results.places, (place) => place.name), ["Nearest", "Second", "Restaurant"]);
  assert.ok(results.places[0].distanceKm < results.places[1].distanceKm);
});

test("transit route cards omit addresses and intermediate stops and format estimated time", async () => {
  const firstStation = metroData.lines.find((line) => line.id === "M1").stationIds[0];
  const lastStation = metroData.lines.find((line) => line.id === "M1").stationIds.slice(-1)[0];
  const expectedJourney = map.planTransitJourney(
    [{ id: firstStation, walkingKm: 0.6 }],
    [{ id: lastStation, walkingKm: 0.3 }],
    "metro",
    "fastest"
  );
  assert.ok(expectedJourney.estimatedMinutes > 60);
  const roundedMinutes = Math.round(expectedJourney.estimatedMinutes);
  const hours = Math.floor(roundedMinutes / 60);
  const remainingMinutes = roundedMinutes % 60;
  const expectedTime = expectedJourney.estimatedMinutes > 60
    ? `${hours} ${hours === 1 ? "hour" : "hours"}${remainingMinutes
      ? ` ${remainingMinutes} ${remainingMinutes === 1 ? "minute" : "minutes"}`
      : ""}`
    : `${roundedMinutes} min`;
  const params = new URLSearchParams({
    network: "cairo-transit",
    originName: "Cairo Tower",
    destinationName: "Egyptian Museum",
    displayContext: "test-context",
    frommetroOptions: JSON.stringify([{ id: firstStation, walkingKm: 0.6 }]),
    tometroOptions: JSON.stringify([{ id: lastStation, walkingKm: 0.3 }])
  });
  const list = { innerHTML: "", querySelectorAll: () => [] };
  const elements = new Map([
    ["trip-heading", { textContent: "" }],
    ["trip-subtitle", { textContent: "" }],
    ["routes-list", list]
  ]);
  const appContext = vm.createContext({
    console,
    URLSearchParams,
    document: {
      body: { dataset: { page: "journey" } },
      getElementById: (id) => elements.get(id)
    },
    window: { location: { search: `?${params}` } },
    sessionStorage: {
      getItem: (key) => key === "masar-journey-display-test-context"
        ? JSON.stringify({
            origin: {
              name: "Cairo Tower",
              subtitle: "Nile Corniche · Garden City",
              fullAddress: "Cairo Tower, Nile Corniche, Garden City, Cairo"
            },
            destination: {
              name: "Egyptian Museum",
              subtitle: "Tahrir Square · Downtown Cairo",
              fullAddress: "Egyptian Museum, Tahrir Square, Downtown Cairo"
            }
          })
        : null
    },
    MASAR_STORAGE: {
      fetchCurrentUser: async () => ({ id: 1 }),
      getSavedTrips: async () => []
    },
    MASAR_UI: { renderNavbar() {} },
    MASAR_CAIRO_MAP: map,
    CAIRO_METRO_DATA: metroData
  });
  const appSource = fs.readFileSync(path.join(__dirname, "..", "js", "app.js"), "utf8");
  await vm.runInContext(appSource, appContext, { filename: "js/app.js" });

  assert.equal(elements.get("trip-heading").textContent, "Fastest Route Options:");
  assert.match(list.innerHTML, /FASTEST ESTIMATED ROUTE/);
  assert.match(list.innerHTML, /route-mode-pill">Metro only/);
  assert.match(list.innerHTML, new RegExp(`<strong>${expectedTime.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}<\\/strong>`));
  assert.doesNotMatch(list.innerHTML, /≈|Total estimated time/);
  assert.doesNotMatch(list.innerHTML, /route-stat-pill">\d+ transfers/);
  assert.match(list.innerHTML, /route-stat-pill">12 min walk/);
  assert.match(list.innerHTML, /Nile Corniche · Garden City/);
  assert.doesNotMatch(list.innerHTML, /Full addresses|Cairo Tower, Nile Corniche, Garden City, Cairo/);
  assert.match(list.innerHTML, /Walk ~8 min/);
  assert.match(list.innerHTML, /From <strong>Cairo Tower<\/strong> to <strong>Helwan<\/strong>/);
  assert.match(list.innerHTML, /route-transit-badge">Metro/);
  assert.match(list.innerHTML, /route-line-code">M1/);
  assert.doesNotMatch(list.innerHTML, /route-intermediate-stops|intermediate stop|route-leg-stop-count/);
  assert.match(list.innerHTML, /From <strong>New El-Marg<\/strong> to <strong>Egyptian Museum<\/strong>/);
  assert.match(list.innerHTML, /route-timeline-arrival/);
});
