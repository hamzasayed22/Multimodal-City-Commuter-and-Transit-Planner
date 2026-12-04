const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const context = vm.createContext({ console });
for (const file of ["js/cairo-metro-data.js", "js/cairo-bus-data.js", "js/cairo-map.js"]) {
  const source = fs.readFileSync(path.join(__dirname, "..", file), "utf8");
  vm.runInContext(source, context, { filename: file });
}

const map = vm.runInContext("MASAR_CAIRO_MAP", context);
const metroData = vm.runInContext("CAIRO_METRO_DATA", context);
const busData = vm.runInContext("CAIRO_BUS_DATA", context);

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
  const metroLines = [...svgMarkup.matchAll(/<polyline class="metro-line" points="([^"]+)"/g)];
  const branchPoints = metroLines[4][1].split(" ").map((pair) => pair.split(",").map(Number));

  assert.deepEqual(branchPoints, [
    [1150, 465], [1450, 465], [1450, 365], [1450, 265], [1560, 185], [1680, 185]
  ]);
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

test("Metro map renders station labels, interchange markers, and highlighted route lines", () => {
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
  const routeMap = vm.runInContext("MASAR_CAIRO_MAP", renderContext);
  const start = metroData.lines.find((line) => line.id === "M1").stationIds[0];
  const end = metroData.lines.find((line) => line.id === "M2").stationIds.slice(-1)[0];
  const journey = routeMap.planJourney(start, end);
  const mounted = routeMap.mount();
  mounted.showJourney(journey);

  const svgMarkup = elements.get("cairo-map").innerHTML;
  assert.match(svgMarkup, /class="metro-route-highlight"/);
  assert.match(svgMarkup, /class="station-interchange"/);
  assert.equal((svgMarkup.match(/class="station-label/g) || []).length, metroData.stations.length);
  assert.match(elements.get("metro-legend").innerHTML, /M1 · Helwan ↔ New El-Marg/);
});

test("manual starting points remain selected without Leaflet map support", () => {
  const elements = new Map();
  const inputIds = ["origin-input", "destination-input"];
  inputIds.forEach((id) => elements.set(id, { value: "", addEventListener() {} }));
  ["search-origin-btn", "search-place-btn"].forEach((id) => elements.set(id, { addEventListener() {} }));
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

test("GPS selection fills the starting-point field with Current location", () => {
  const elements = new Map();
  ["origin-input", "destination-input"].forEach((id) =>
    elements.set(id, { value: "", addEventListener() {} }));
  ["search-origin-btn", "search-place-btn"].forEach((id) =>
    elements.set(id, { addEventListener() {} }));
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

test("transit route cards render dynamic summary fields, addresses, and timeline steps", async () => {
  const firstStation = metroData.lines.find((line) => line.id === "M1").stationIds[0];
  const lastStation = metroData.lines.find((line) => line.id === "M1").stationIds.slice(-1)[0];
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

  assert.match(list.innerHTML, /FASTEST ESTIMATED ROUTE/);
  assert.match(list.innerHTML, /route-mode-pill">Metro only/);
  assert.match(list.innerHTML, /Total estimated time/);
  assert.match(list.innerHTML, /route-stat-pill">0 transfers/);
  assert.match(list.innerHTML, /route-stat-pill">12 min walk/);
  assert.match(list.innerHTML, /Nile Corniche · Garden City/);
  assert.match(list.innerHTML, /Full addresses/);
  assert.match(list.innerHTML, /Cairo Tower, Nile Corniche, Garden City, Cairo/);
  assert.match(list.innerHTML, /Walk ~8 min/);
  assert.match(list.innerHTML, /From <strong>Cairo Tower<\/strong> to <strong>Helwan<\/strong>/);
  assert.match(list.innerHTML, /route-transit-badge">Metro/);
  assert.match(list.innerHTML, /route-line-code">M1/);
  assert.match(list.innerHTML, /route-intermediate-stops/);
  assert.match(list.innerHTML, /From <strong>New El-Marg<\/strong> to <strong>Egyptian Museum<\/strong>/);
  assert.match(list.innerHTML, /route-timeline-arrival/);
});
