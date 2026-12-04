const MASAR_CAIRO_MAP = (() => {
  const WIDTH = 1320;
  const HEIGHT = 1450;
  const stations = CAIRO_METRO_DATA.stations;
  const stationById = new Map(stations.map((station) => [station.id, station]));
  const lineById = new Map(CAIRO_METRO_DATA.lines.map((line) => [line.id, line]));
  const busStopById = new Map(CAIRO_BUS_DATA.stops.map((stop) => [stop.id, stop]));
  const busRouteById = new Map(CAIRO_BUS_DATA.routes.map((route) => [route.id, route]));
  const busRoutesByStop = new Map();
  const transitGraphs = new Map();
  const MAX_ACCESS_WALK_KM = 2.5;
  const MAX_ACCESS_STOPS = 12;
  const WORLD_WIDTH = WIDTH;
  const MIN_ZOOM = 0.55;
  const DEFAULT_ZOOM = 0.84;
  const LAYOUT_SCALE = 1.13;

  CAIRO_BUS_DATA.patterns.forEach((pattern) => {
    pattern.stopIds.forEach((rawStopId) => {
      const stopId = `BUS_${rawStopId}`;
      if (!busRoutesByStop.has(stopId)) busRoutesByStop.set(stopId, new Set());
      busRoutesByStop.get(stopId).add(pattern.routeId);
    });
  });

  const METRO_SCHEMATIC_ANCHORS = {
    M1: [
      [0, 450, 1300], [1, 450, 1255], [2, 450, 1210], [3, 450, 1165],
      [4, 450, 1120], [5, 450, 1075], [6, 450, 1030], [7, 450, 985],
      [8, 450, 940], [9, 450, 895], [10, 450, 850], [11, 450, 805],
      [12, 450, 760], [13, 450, 715], [14, 450, 670], [15, 450, 625],
      [16, 420, 585], [17, 400, 545], [18, 380, 500], [19, 340, 470],
      [20, 340, 440], [21, 340, 410], [22, 370, 370], [23, 400, 330],
      [24, 430, 290], [25, 460, 250], [26, 480, 220], [27, 500, 190],
      [28, 520, 160], [29, 540, 130], [30, 560, 105], [31, 590, 90],
      [32, 620, 75], [33, 650, 60], [34, 680, 45]
    ],
    M2: [
      [0, 120, 865], [1, 120, 825], [2, 120, 785], [3, 120, 745],
      [4, 120, 705], [5, 120, 670], [6, 190, 660], [7, 260, 630],
      [8, 320, 590], [9, 380, 500], [10, 420, 465], [11, 460, 430],
      [12, 340, 410], [13, 340, 365], [14, 340, 320], [15, 340, 275],
      [16, 340, 230], [17, 340, 190], [18, 340, 150], [19, 340, 110]
    ],
    M3: [
      [0, 120, 670], [1, 200, 620], [2, 190, 585], [3, 175, 550],
      [4, 155, 520], [5, 135, 490], [6, 115, 460], [7, 90, 430],
      [8, 225, 510], [9, 275, 490], [10, 315, 475], [11, 340, 470],
      [12, 460, 430], [13, 500, 390], [14, 525, 350], [15, 550, 310],
      [16, 575, 270], [17, 605, 235], [18, 635, 205], [19, 665, 180],
      [20, 695, 155], [21, 725, 130], [22, 755, 110], [23, 785, 95],
      [24, 815, 85], [25, 845, 75], [26, 875, 70], [27, 905, 65],
      [28, 935, 60], [29, 965, 55], [30, 995, 50]
    ]
  };

  const LRT_SCHEMATIC_POINTS = {
    LRT_obour: [1040, 95],
    LRT_mostakbal: [1085, 145],
    LRT_shorouk: [1125, 205],
    LRT_new_heliopolis: [1150, 270],
    LRT_badr: [1165, 340],
    LRT_robeeki: [1140, 410],
    LRT_capital_gardens: [1110, 480],
    LRT_capital_airport: [1080, 550],
    LRT_arts_culture: [1050, 620],
    LRT_cathedral: [1030, 690],
    LRT_strategic_command: [1010, 760],
    LRT_sports_city: [990, 830],
    LRT_central_capital: [970, 900],
    LRT_industrial_park: [1210, 340],
    LRT_knowledge_city: [1210, 285],
    LRT_west_ramadan: [1210, 230],
    LRT_tenth_ramadan: [1240, 185],
    LRT_city_center: [1270, 145]
  };
  const LRT_CITY_BRANCH_STATIONS = new Set([
    "LRT_industrial_park",
    "LRT_knowledge_city",
    "LRT_west_ramadan",
    "LRT_tenth_ramadan",
    "LRT_city_center"
  ]);

  function scaleSchematicPoint(point) {
    return {
      x: WIDTH / 2 + (point.x - WIDTH / 2) * LAYOUT_SCALE,
      y: HEIGHT / 2 + (point.y - HEIGHT / 2) * LAYOUT_SCALE
    };
  }

  function projectForLine(station, lineId) {
    if (station.id === "M3_adly_mansour" && lineId !== "M3") {
      return projectForLine(station, "M3");
    }
    if (lineId.startsWith("LRT") && LRT_SCHEMATIC_POINTS[station.id]) {
      const [x, y] = LRT_SCHEMATIC_POINTS[station.id];
      return scaleSchematicPoint({ x, y });
    }
    const line = lineById.get(lineId);
    const anchors = METRO_SCHEMATIC_ANCHORS[lineId];
    const stationIndex = line ? line.stationIds.indexOf(station.id) : -1;
    if (!anchors || stationIndex < 0) {
      throw new Error(`Missing schematic position for ${station.id} on ${lineId}.`);
    }
    let lower = anchors[0];
    let upper = anchors[anchors.length - 1];
    for (let index = 1; index < anchors.length; index += 1) {
      if (stationIndex <= anchors[index][0]) {
        lower = anchors[index - 1];
        upper = anchors[index];
        break;
      }
    }
    const ratio = (stationIndex - lower[0]) / (upper[0] - lower[0]);
    return scaleSchematicPoint({
      x: lower[1] + (upper[1] - lower[1]) * ratio,
      y: lower[2] + (upper[2] - lower[2]) * ratio
    });
  }

  function getStationPoint(station) {
    if (LRT_CITY_BRANCH_STATIONS.has(station.id)) return projectForLine(station, "LRT_CITY");
    return projectForLine(station, station.id === "M3_adly_mansour" ? "M3" : station.lines[0]);
  }

  function distanceKm(a, b) {
    const radians = (value) => (value * Math.PI) / 180;
    const latDelta = radians(b.lat - a.lat);
    const lonDelta = radians(b.lon - a.lon);
    const haversine =
      Math.sin(latDelta / 2) ** 2 +
      Math.cos(radians(a.lat)) * Math.cos(radians(b.lat)) * Math.sin(lonDelta / 2) ** 2;
    return 6371 * 2 * Math.atan2(Math.sqrt(haversine), Math.sqrt(1 - haversine));
  }

  function nearestStation(lat, lon) {
    return stations.reduce((nearest, station) => {
      const distance = distanceKm({ lat, lon }, station);
      return !nearest || distance < nearest.distanceKm ? { station, distanceKm: distance } : nearest;
    }, null);
  }

  function getTransitStops(mode = "mixed") {
    const metroStops = mode === "bus"
      ? []
      : stations.map((station) => ({ ...station, mode: "metro" }));
    const busStops = mode === "metro"
      ? []
      : CAIRO_BUS_DATA.stops
          .filter((stop) => !stop.id.startsWith("BRT_"))
          .map((stop) => ({ ...stop, mode: "bus" }));
    return [...metroStops, ...busStops];
  }

  function getTransitStopLabel(stop) {
    if (stop.mode === "metro" || stationById.has(stop.id)) {
      const lines = stop.lines || stationById.get(stop.id).lines;
      return `${stop.name} — Metro ${lines.join("/")}`;
    }
    const routeIds = Array.from(busRoutesByStop.get(stop.id) || []).slice(0, 2);
    const routeNames = routeIds.map((id) => busRouteById.get(id)).filter(Boolean)
      .map((route) => route.name);
    return `${stop.name} — Bus${routeNames.length ? ` ${routeNames.join("/")}` : ""}`;
  }

  function findTransitStop(value, mode = "mixed") {
    const normalized = String(value || "").trim().toLocaleLowerCase();
    if (!normalized) return null;
    const allowedStops = getTransitStops(mode);
    return allowedStops.find((stop) =>
      stop.id.toLocaleLowerCase() === normalized ||
      getTransitStopLabel(stop).toLocaleLowerCase() === normalized ||
      stop.name.toLocaleLowerCase() === normalized ||
      (stop.nameAr && stop.nameAr.toLocaleLowerCase() === normalized)
    ) || null;
  }

  function getTransitStop(stopId) {
    const metro = stationById.get(stopId);
    if (metro) return { ...metro, mode: "metro" };
    const bus = busStopById.get(stopId);
    return bus ? { ...bus, mode: "bus" } : null;
  }

  function findStation(name) {
    const normalized = String(name || "").trim().toLocaleLowerCase();
    return stations.find((station) => station.name.toLocaleLowerCase() === normalized) || null;
  }

  function getLineLabel(lineOrId) {
    const line = typeof lineOrId === "string" ? lineById.get(lineOrId) : lineOrId;
    const first = line && stationById.get(line.stationIds[0]);
    const last = line && stationById.get(line.stationIds[line.stationIds.length - 1]);
    return line && first && last
      ? `${line.id} · ${first.name} ↔ ${last.name}`
      : "Unknown Metro line";
  }

  function planJourney(fromId, toId, sortBy = "duration") {
    if (!stationById.has(fromId) || !stationById.has(toId)) return null;
    if (fromId === toId) return { stationIds: [fromId], segments: [], transfers: 0, distanceKm: 0 };

    const graph = new Map();
    CAIRO_METRO_DATA.lines.forEach((line) => {
      for (let index = 0; index < line.stationIds.length - 1; index += 1) {
        const from = line.stationIds[index];
        const to = line.stationIds[index + 1];
        if (!graph.has(from)) graph.set(from, []);
        if (!graph.has(to)) graph.set(to, []);
        graph.get(from).push({ stationId: to, lineId: line.id });
        graph.get(to).push({ stationId: from, lineId: line.id });
      }
    });

    const startKey = `${fromId}|`;
    const costs = new Map([[startKey, { stationId: fromId, lineId: null, stops: 0, transfers: 0 }]]);
    const previous = new Map();
    const visited = new Set();
    let destinationKey = null;
    const isBetter = (candidate, existing) => {
      const candidatePrimary = sortBy === "transfers" ? candidate.transfers : candidate.stops;
      const existingPrimary = sortBy === "transfers" ? existing.transfers : existing.stops;
      const candidateSecondary = sortBy === "transfers" ? candidate.stops : candidate.transfers;
      const existingSecondary = sortBy === "transfers" ? existing.stops : existing.transfers;
      return candidatePrimary < existingPrimary ||
        (candidatePrimary === existingPrimary && candidateSecondary < existingSecondary);
    };

    while (true) {
      let currentKey = null;
      for (const [key, cost] of costs) {
        if (!visited.has(key) && (!currentKey || isBetter(cost, costs.get(currentKey)))) currentKey = key;
      }
      if (!currentKey) break;

      const current = costs.get(currentKey);
      visited.add(currentKey);
      if (current.stationId === toId) {
        destinationKey = currentKey;
        break;
      }

      for (const edge of graph.get(current.stationId) || []) {
        const key = `${edge.stationId}|${edge.lineId}`;
        const candidate = {
          stationId: edge.stationId,
          lineId: edge.lineId,
          stops: current.stops + 1,
          transfers: current.transfers + (current.lineId && current.lineId !== edge.lineId ? 1 : 0)
        };
        if (!costs.has(key) || isBetter(candidate, costs.get(key))) {
          costs.set(key, candidate);
          previous.set(key, { key: currentKey });
        }
      }
    }
    if (!destinationKey) return null;

    const stationIds = [toId];
    const edgeLines = [];
    let currentKey = destinationKey;
    while (currentKey !== startKey) {
      const current = costs.get(currentKey);
      edgeLines.unshift(current.lineId);
      const step = previous.get(currentKey);
      currentKey = step.key;
      if (currentKey !== startKey) stationIds.unshift(costs.get(currentKey).stationId);
    }
    stationIds.unshift(fromId);

    const segments = [];
    edgeLines.forEach((lineId, index) => {
      const last = segments[segments.length - 1];
      if (last && last.lineId === lineId) {
        last.toId = stationIds[index + 1];
        last.stops += 1;
      } else {
        segments.push({
          lineId,
          fromId: stationIds[index],
          toId: stationIds[index + 1],
          stops: 1
        });
      }
    });

    let distance = 0;
    for (let index = 0; index < stationIds.length - 1; index += 1) {
      distance += distanceKm(stationById.get(stationIds[index]), stationById.get(stationIds[index + 1]));
    }

    return {
      stationIds,
      segments,
      transfers: Math.max(0, segments.length - 1),
      distanceKm: distance
    };
  }

  function compareCosts(a, b, sortBy) {
    const first = sortBy === "fastest"
      ? a.estimatedMinutes - b.estimatedMinutes
      : a.transfers - b.transfers;
    if (first) return first;
    const second = sortBy === "fastest"
      ? a.transfers - b.transfers
      : a.estimatedMinutes - b.estimatedMinutes;
    if (second) return second;
    if (a.stopCount !== b.stopCount) return a.stopCount - b.stopCount;
    return a.walkingKm - b.walkingKm;
  }

  function addGraphEdge(graph, fromId, toId, edge) {
    if (!graph.has(fromId)) graph.set(fromId, []);
    graph.get(fromId).push({ ...edge, fromId, toId });
  }

  function buildTransitGraph(mode) {
    if (transitGraphs.has(mode)) return transitGraphs.get(mode);
    const stops = getTransitStops(mode);
    const stopById = new Map(stops.map((stop) => [stop.id, stop]));
    const graph = new Map(stops.map((stop) => [stop.id, []]));

    if (mode !== "bus") {
      CAIRO_METRO_DATA.lines.forEach((line) => {
        for (let index = 0; index < line.stationIds.length - 1; index += 1) {
          const fromId = line.stationIds[index];
          const toId = line.stationIds[index + 1];
          const edge = { kind: "ride", mode: "metro", routeId: line.id };
          addGraphEdge(graph, fromId, toId, edge);
          addGraphEdge(graph, toId, fromId, edge);
        }
      });
    }

    if (mode !== "metro") {
      CAIRO_BUS_DATA.patterns.forEach((pattern) => {
        if (pattern.approximate) return;
        const route = busRouteById.get(pattern.routeId);
        if (!route) return;
        const stopIds = pattern.stopIds.map((id) => `BUS_${id}`);
        for (let index = 0; index < stopIds.length - 1; index += 1) {
          const fromId = stopIds[index];
          const toId = stopIds[index + 1];
          if (!stopById.has(fromId) || !stopById.has(toId)) continue;
          const edge = { kind: "ride", mode: "bus", routeId: route.id };
          addGraphEdge(graph, fromId, toId, edge);
          if (pattern.bidirectional) addGraphEdge(graph, toId, fromId, edge);
        }
      });
    }

    const latitudeStep = 0.005;
    const longitudeStep = 0.006;
    const cells = new Map();
    const cellKey = (lat, lon) =>
      `${Math.floor(lat / latitudeStep)}:${Math.floor(lon / longitudeStep)}`;

    stops.forEach((stop) => {
      const latCell = Math.floor(stop.lat / latitudeStep);
      const lonCell = Math.floor(stop.lon / longitudeStep);
      for (let latOffset = -1; latOffset <= 1; latOffset += 1) {
        for (let lonOffset = -1; lonOffset <= 1; lonOffset += 1) {
          const nearby = cells.get(`${latCell + latOffset}:${lonCell + lonOffset}`) || [];
          nearby.forEach((otherId) => {
            const other = stopById.get(otherId);
            const crossMode = stop.mode !== other.mode;
            if (!crossMode && stop.mode === "metro") return;
            if (crossMode && mode !== "mixed") return;
            const maxDistanceKm = crossMode ? 0.35 : stop.mode === "metro" ? 0.2 : 0.12;
            const distanceKmValue = distanceKm(stop, other);
            if (distanceKmValue <= maxDistanceKm) {
              const edge = { kind: "walk", distanceKm: distanceKmValue };
              addGraphEdge(graph, stop.id, other.id, edge);
              addGraphEdge(graph, other.id, stop.id, edge);
            }
          });
        }
      }
      const key = cellKey(stop.lat, stop.lon);
      if (!cells.has(key)) cells.set(key, []);
      cells.get(key).push(stop.id);
    });

    const transitGraph = { graph, stopById };
    transitGraphs.set(mode, transitGraph);
    return transitGraph;
  }

  function planTransitJourney(fromInput, toInput, mode = "mixed", sortBy = "stops") {
    if (!["metro", "mixed", "bus"].includes(mode)) return null;
    const { graph, stopById } = buildTransitGraph(mode);
    const normalizeOptions = (input) => {
      const options = Array.isArray(input) ? input : [{ id: input, walkingKm: 0 }];
      return options.map((option) => {
        const id = typeof option === "string" ? option : option && option.id;
        const walkingKm = typeof option === "string" ? 0 : Number(option && option.walkingKm);
        return id && stopById.has(id) && Number.isFinite(walkingKm) && walkingKm >= 0
          ? { id, walkingKm }
          : null;
      }).filter(Boolean);
    };
    const fromOptions = normalizeOptions(fromInput);
    const toOptions = normalizeOptions(toInput);
    if (!fromOptions.length || !toOptions.length) return null;

    const destinationOptions = new Map();
    toOptions.forEach((option) => {
      const existing = destinationOptions.get(option.id);
      if (!existing || option.walkingKm < existing.walkingKm) {
        destinationOptions.set(option.id, option);
      }
    });

    const stateKey = (nodeId, routeId) => `${nodeId}|${routeId}`;
    const costs = new Map();
    const queue = [];
    function push(state) {
      queue.push(state);
      let index = queue.length - 1;
      while (index > 0) {
        const parent = Math.floor((index - 1) / 2);
        if (compareCosts(queue[parent], state, sortBy) <= 0) break;
        queue[index] = queue[parent];
        index = parent;
      }
      queue[index] = state;
    }
    function pop() {
      const first = queue[0];
      const last = queue.pop();
      if (queue.length) {
        let index = 0;
        while (true) {
          const left = index * 2 + 1;
          const right = left + 1;
          if (left >= queue.length) break;
          const child = right < queue.length &&
            compareCosts(queue[right], queue[left], sortBy) < 0 ? right : left;
          if (compareCosts(queue[child], last, sortBy) >= 0) break;
          queue[index] = queue[child];
          index = child;
        }
        queue[index] = last;
      }
      return first;
    }

    fromOptions.forEach((option) => {
      const initial = {
        nodeId: option.id,
        routeId: "",
        stopCount: 0,
        transfers: 0,
        walkingKm: option.walkingKm,
        estimatedMinutes: (option.walkingKm / 4.5) * 60,
        previous: null,
        edge: null,
        startStopId: option.id,
        originWalkingKm: option.walkingKm
      };
      const key = stateKey(initial.nodeId, initial.routeId);
      if (!costs.has(key) || compareCosts(initial, costs.get(key), sortBy) < 0) {
        costs.set(key, initial);
        push(initial);
      }
    });

    let destination = null;
    while (queue.length) {
      const current = pop();
      const currentKey = stateKey(current.nodeId, current.routeId);
      if (costs.get(currentKey) !== current) continue;
      const destinationOption = destinationOptions.get(current.nodeId);
      if (destinationOption && current.stopCount > 0) {
        const completed = {
          ...current,
          endStopId: current.nodeId,
          destinationWalkingKm: destinationOption.walkingKm,
          walkingKm: current.walkingKm + destinationOption.walkingKm,
          estimatedMinutes: current.estimatedMinutes + (destinationOption.walkingKm / 4.5) * 60
        };
        if (!destination || compareCosts(completed, destination, sortBy) < 0) {
          destination = completed;
        }
      }
      if (destination && compareCosts(current, destination, sortBy) >= 0) break;

      (graph.get(current.nodeId) || []).forEach((edge) => {
        const isRide = edge.kind === "ride";
        const nextRouteId = isRide ? edge.routeId : current.routeId;
        const edgeDistanceKm = distanceKm(stopById.get(edge.fromId), stopById.get(edge.toId));
        const edgeMinutes = edge.kind === "walk"
          ? (edge.distanceKm / 4.5) * 60
          : (edgeDistanceKm * 1.25 / (edge.mode === "metro" ? 30 : 15)) * 60 +
            (edge.mode === "metro" ? 0.7 : 1);
        const transferMinutes = isRide && current.routeId && current.routeId !== edge.routeId ? 4 : 0;
        const candidate = {
          nodeId: edge.toId,
          routeId: nextRouteId,
          stopCount: current.stopCount + (isRide ? 1 : 0),
          transfers: current.transfers + (isRide && current.routeId && current.routeId !== edge.routeId ? 1 : 0),
          walkingKm: current.walkingKm + (edge.kind === "walk" ? edge.distanceKm : 0),
          estimatedMinutes: current.estimatedMinutes + edgeMinutes + transferMinutes,
          startStopId: current.startStopId,
          originWalkingKm: current.originWalkingKm,
          previous: current,
          edge
        };
        const key = stateKey(candidate.nodeId, candidate.routeId);
        if (!costs.has(key) || compareCosts(candidate, costs.get(key), sortBy) < 0) {
          costs.set(key, candidate);
          push(candidate);
        }
      });
    }
    if (!destination) return null;

    const edges = [];
    for (let state = destination; state && state.edge; state = state.previous) {
      edges.unshift(state.edge);
    }
    const legs = [];
    let transitDistanceKm = 0;
    edges.forEach((edge) => {
      if (edge.kind === "walk") {
        legs.push(edge);
        return;
      }
      const previous = legs[legs.length - 1];
      if (previous && previous.kind === "ride" &&
          previous.routeId === edge.routeId && previous.toId === edge.fromId) {
        previous.toId = edge.toId;
        previous.stops += 1;
        previous.stopIds.push(edge.toId);
      } else {
        legs.push({ ...edge, stops: 1, stopIds: [edge.fromId, edge.toId] });
      }
      transitDistanceKm += distanceKm(stopById.get(edge.fromId), stopById.get(edge.toId));
    });

    const stopIds = [destination.startStopId];
    edges.forEach((edge) => {
      if (edge.kind !== "walk" || edge.distanceKm > 0.025) stopIds.push(edge.toId);
    });

    return {
      legs,
      stopIds,
      stopCount: destination.stopCount,
      transfers: destination.transfers,
      walkingKm: destination.walkingKm,
      estimatedMinutes: destination.estimatedMinutes,
      transitDistanceKm,
      startStopId: destination.startStopId,
      endStopId: destination.endStopId,
      originWalkingKm: destination.originWalkingKm,
      destinationWalkingKm: destination.destinationWalkingKm
    };
  }

  function nearestTransitStops(lat, lon, mode = "mixed") {
    const location = { lat: Number(lat), lon: Number(lon) };
    if (!Number.isFinite(location.lat) || !Number.isFinite(location.lon)) return [];
    return getTransitStops(mode)
      .map((stop) => ({ stop, distanceKm: distanceKm(location, stop) }))
      .filter((option) => option.distanceKm <= MAX_ACCESS_WALK_KM)
      .sort((a, b) => a.distanceKm - b.distanceKm)
      .slice(0, MAX_ACCESS_STOPS);
  }

  function nearestTransitStop(lat, lon, mode = "mixed") {
    return getTransitStops(mode).reduce((nearest, stop) => {
      const distance = distanceKm({ lat, lon }, stop);
      return !nearest || distance < nearest.distanceKm ? { stop, distanceKm: distance } : nearest;
    }, null);
  }

  function mount({ onStationSelected } = {}) {
    const svg = document.getElementById("cairo-map");
    const mapStatus = document.getElementById("map-status");
    if (!svg || !mapStatus) return null;

    let zoom = DEFAULT_ZOOM;
    let centerX = WIDTH / 2;
    let centerY = HEIGHT / 2;
    let drag = null;
    let preserveFocusedCenter = false;
    let selectedStationId = null;
    let highlightedStationId = null;
    let visibleStationIds = null;
    let routeStationIds = new Set();
    let stationLineLabels = new Map();
    let transferStationIds = new Set();
    let visibleLineIds = null;
    let routeStartId = null;
    let routeEndId = null;
    let routeSegments = [];

    function getLabelFontSize(stationCount, isDefault = false) {
      const rect = typeof svg.getBoundingClientRect === "function"
        ? svg.getBoundingClientRect()
        : null;
      const scale = rect && rect.width && rect.height
        ? Math.min(rect.width / WIDTH, rect.height / HEIGHT)
        : 0.55;
      const targetPixels = isDefault ? 6 : stationCount > 20 ? 10 : 12;
      return targetPixels / Math.max(scale * zoom, 0.05);
    }

    function render() {
      const defaultLayout = visibleStationIds === null && visibleLineIds === null;
      const labelCount = visibleStationIds ? visibleStationIds.size : stations.length;
      const labelFontSize = getLabelFontSize(labelCount, defaultLayout);
      const lineLabelFontSize = labelFontSize * 1.22;
      const shapeMarkup = CAIRO_METRO_DATA.lines
        .filter((line) => visibleLineIds === null || visibleLineIds.has(line.id))
        .map((line) => {
          const points = line.stationIds.map((stationId) => {
            const point = projectForLine(stationById.get(stationId), line.id);
            return `${point.x.toFixed(1)},${point.y.toFixed(1)}`;
          }).join(" ");
          const highlightClass = visibleLineIds && visibleLineIds.has(line.id) ? " is-line-highlight" : "";
          const lineClass = ` line-${line.id.toLowerCase()}`;
          return `<polyline class="metro-line-halo${lineClass}${highlightClass}" points="${points}" />
                  <polyline class="metro-line${lineClass}${highlightClass}" points="${points}" />`;
        }).join("");

      const routeMarkup = routeSegments.map((segment) => {
        const line = lineById.get(segment.lineId);
        if (!line) return "";
        const fromIndex = line.stationIds.indexOf(segment.fromId);
        const toIndex = line.stationIds.indexOf(segment.toId);
        if (fromIndex < 0 || toIndex < 0) return "";
        const step = fromIndex <= toIndex ? 1 : -1;
        const points = [];
        for (let index = fromIndex; ; index += step) {
          const station = stationById.get(line.stationIds[index]);
          const point = projectForLine(station, line.id);
          points.push(`${point.x.toFixed(1)},${point.y.toFixed(1)}`);
          if (index === toIndex) break;
        }
        const pointList = points.join(" ");
        const lineClass = ` line-${line.id.toLowerCase()}`;
        return `<polyline class="metro-route-highlight-halo${lineClass}" points="${pointList}" />
                <polyline class="metro-route-highlight${lineClass}" points="${pointList}" />`;
      }).join("");

      const stationMarkup = stations
        .filter((station) => visibleStationIds === null || visibleStationIds.has(station.id))
        .map((station, index) => {
          const point = getStationPoint(station);
          const branchLabelOffsets = {
            LRT_industrial_park: { x: 18, y: 5, right: true },
            LRT_knowledge_city: { x: 18, y: 5, right: true },
            LRT_west_ramadan: { x: 18, y: 5, right: true },
            LRT_tenth_ramadan: { x: 0, y: -17, right: false },
            LRT_city_center: { x: -18, y: 5, right: false }
          };
          const branchLabel = branchLabelOffsets[station.id];
          const labelRight = branchLabel ? branchLabel.right : index % 2 === 0;
          const labelX = point.x + (branchLabel ? branchLabel.x : labelRight ? 14 : -14);
          const labelY = point.y + (branchLabel ? branchLabel.y : ((index % 3) - 1) * 3);
          const classes = [
            "map-station",
            station.lines.length > 1 ? "is-interchange" : "",
            selectedStationId === station.id ? "is-selected" : "",
            highlightedStationId === station.id ? "is-search-result" : "",
            routeStationIds.has(station.id) ? "is-route" : "",
            transferStationIds.has(station.id) ? "is-transfer" : "",
            routeStartId === station.id ? "is-route-start" : "",
            routeEndId === station.id ? "is-route-end" : ""
          ].filter(Boolean).join(" ");
          const lineLabels = Array.from(stationLineLabels.get(station.id) || [])
            .map((lineId) => {
              const line = lineById.get(lineId);
              return `<tspan class="station-line-label" style="font-size:${lineLabelFontSize.toFixed(1)}px;fill:${line.color};font-weight:800">${lineId}</tspan>`;
            }).join(`<tspan class="station-label-separator"> / </tspan>`);
          const labelText = station.name;
          const label = defaultLayout || (visibleStationIds && visibleStationIds.has(station.id))
            ? `<text class="station-label${labelRight ? " label-right" : " label-left"}"
                     x="${labelX.toFixed(1)}" y="${labelY.toFixed(1)}"
                     style="font-size:${labelFontSize.toFixed(1)}px;stroke-width:${(labelFontSize * 0.18).toFixed(1)}px">${lineLabels}${lineLabels ? `<tspan class="station-label-separator"> · </tspan>` : ""}<tspan class="station-name-label">${labelText}</tspan></text>`
            : "";
          const transferHalo = transferStationIds.has(station.id)
            ? `<circle class="transfer-halo" cx="${point.x.toFixed(1)}" cy="${point.y.toFixed(1)}" r="10" />`
            : "";
          return `<g class="${classes}" data-station-id="${station.id}" role="button" tabindex="0"
                      aria-label="${station.name}; lines ${station.lines.join(", ") || "not in route feed"}">
                    <circle class="station-hit" cx="${point.x.toFixed(1)}" cy="${point.y.toFixed(1)}" r="17" />
                    ${transferHalo}
                    <circle class="station-dot" cx="${point.x.toFixed(1)}" cy="${point.y.toFixed(1)}" r="5" />
                    ${label}
                  </g>`;
        }).join("");

      const gridStep = WIDTH / 4;
      let gridPath = `M -4000 ${HEIGHT * 0.25} H ${WORLD_WIDTH + 4000} M -4000 ${HEIGHT * 0.5} H ${WORLD_WIDTH + 4000} M -4000 ${HEIGHT * 0.75} H ${WORLD_WIDTH + 4000}`;
      for (let gx = 0; gx <= WORLD_WIDTH; gx += gridStep) gridPath += ` M ${gx} -4000 V ${HEIGHT + 4000}`;

      svg.innerHTML = `<rect class="map-background" x="-4000" y="-4000" width="${WORLD_WIDTH + 8000}" height="${HEIGHT + 8000}" />
                       <g class="map-grid">
                         <path d="${gridPath}" />
                       </g>
                       <g class="map-lines">${shapeMarkup}</g>
                       <g class="map-route">${routeMarkup}</g>
                       <g class="map-stations">${stationMarkup}</g>`;

      mapStatus.textContent = `${stations.length} Metro stations · Search a station to reveal its line.`;
      updateView();
    }

    function updateView() {
      const width = WIDTH / zoom;
      const height = HEIGHT / zoom;
      const clampCenter = (center, size, world) =>
        size >= world ? world / 2 : Math.max(size / 2, Math.min(world - size / 2, center));
      if (!preserveFocusedCenter) {
        centerX = clampCenter(centerX, width, WORLD_WIDTH);
        centerY = clampCenter(centerY, height, HEIGHT);
      }
      const x = centerX - width / 2;
      const y = centerY - height / 2;
      svg.setAttribute("viewBox", `${x} ${y} ${width} ${height}`);
    }

    function changeZoom(factor) {
      zoom = Math.max(MIN_ZOOM, Math.min(5, zoom * factor));
      preserveFocusedCenter = false;
      updateView();
    }

    function chooseStation(station) {
      if (!station) return;
      if (onStationSelected && onStationSelected(station) === false) return;
      selectedStationId = station.id;
      render();
      mapStatus.textContent = `${station.name} · Metro ${station.lines.join(", ")}`;
    }

    function showJourney(journey) {
      routeStationIds = new Set(journey.stationIds);
      visibleStationIds = new Set(journey.stationIds);
      visibleLineIds = new Set();
      highlightedStationId = null;
      routeSegments = journey.segments;
      stationLineLabels.clear();
      const labeledLines = new Set();
      routeSegments.forEach((segment) => {
        const labelLineId = segment.lineId === "LRT_CITY" ? "LRT" : segment.lineId;
        if (!labeledLines.has(labelLineId)) {
          addStationLineLabel(segment.fromId, segment.lineId);
          labeledLines.add(labelLineId);
        }
      });
      transferStationIds = new Set();
      for (let index = 1; index < journey.segments.length; index += 1) {
        if (journey.segments[index - 1].lineId !== journey.segments[index].lineId) {
          transferStationIds.add(journey.segments[index].fromId);
        }
      }
      routeStartId = journey.stationIds[0];
      routeEndId = journey.stationIds[journey.stationIds.length - 1];
      selectedStationId = null;
      zoomToRoute();
      render();
      mapStatus.textContent = `Route highlighted: ${stationById.get(routeStartId).name} to ${stationById.get(routeEndId).name}.`;
    }

    function zoomToRoute() {
      if (!routeStationIds.size) return;
      fitStations(routeStationIds);
    }

    function fitStations(stationIds) {
      const points = Array.from(stationIds, (id) => getStationPoint(stationById.get(id)));
      const minX = Math.min(...points.map((point) => point.x));
      const maxX = Math.max(...points.map((point) => point.x));
      const minY = Math.min(...points.map((point) => point.y));
      const maxY = Math.max(...points.map((point) => point.y));
      const routeWidth = Math.max(80, maxX - minX);
      const routeHeight = Math.max(80, maxY - minY);
      const fitRatio = stationIds.size > 20 ? 0.72 : 0.82;
      zoom = Math.max(MIN_ZOOM, Math.min(5, (WIDTH * fitRatio) / routeWidth, (HEIGHT * fitRatio) / routeHeight));
      centerX = (minX + maxX) / 2;
      centerY = (minY + maxY) / 2;
      preserveFocusedCenter = true;
    }

    function addStationLineLabel(stationId, lineId) {
      const labelLineId = lineId === "LRT_CITY" ? "LRT" : lineId;
      if (!stationLineLabels.has(stationId)) stationLineLabels.set(stationId, new Set());
      stationLineLabels.get(stationId).add(labelLineId);
    }

    function showStationLines(stationId) {
      const station = stationById.get(stationId);
      if (!station) return false;
      routeStationIds.clear();
      transferStationIds.clear();
      routeStartId = null;
      routeEndId = null;
      routeSegments = [];
      visibleLineIds = new Set();
      visibleStationIds = new Set();
      station.lines.forEach((lineId) => {
        const line = lineById.get(lineId);
        if (line) {
          visibleLineIds.add(lineId);
          line.stationIds.forEach((id) => visibleStationIds.add(id));
        }
      });
      if (visibleLineIds.has("LRT")) {
        const branch = lineById.get("LRT_CITY");
        visibleLineIds.add("LRT_CITY");
        branch.stationIds.forEach((id) => visibleStationIds.add(id));
      }
      stationLineLabels.clear();
      const labeledLines = new Set();
      visibleLineIds.forEach((lineId) => {
        const line = lineById.get(lineId);
        const labelLineId = lineId === "LRT_CITY" ? "LRT" : lineId;
        if (line && !labeledLines.has(labelLineId)) {
          addStationLineLabel(line.stationIds[0], lineId);
          labeledLines.add(labelLineId);
        }
      });
      selectedStationId = station.id;
      highlightedStationId = station.id;
      fitStations(visibleStationIds);
      render();
      mapStatus.textContent = `Showing ${station.lines.join(", ")} stations · ${station.name}`;
      return true;
    }

    function reset() {
      selectedStationId = null;
      highlightedStationId = null;
      visibleStationIds = null;
      visibleLineIds = null;
      routeStationIds.clear();
      stationLineLabels.clear();
      transferStationIds.clear();
      routeStartId = null;
      routeEndId = null;
      routeSegments = [];
      preserveFocusedCenter = false;
      zoom = DEFAULT_ZOOM;
      centerX = WIDTH / 2;
      centerY = HEIGHT / 2;
      render();
    }

    svg.addEventListener("click", (event) => {
      const marker = event.target.closest("[data-station-id]");
      if (marker) chooseStation(stationById.get(marker.dataset.stationId));
    });
    svg.addEventListener("keydown", (event) => {
      const marker = event.target.closest("[data-station-id]");
      if (marker && (event.key === "Enter" || event.key === " ")) {
        event.preventDefault();
        chooseStation(stationById.get(marker.dataset.stationId));
      }
    });
    svg.addEventListener("pointerdown", (event) => {
      if (event.target.closest("[data-station-id]")) return;
      drag = { x: event.clientX, y: event.clientY, centerX, centerY };
      svg.setPointerCapture(event.pointerId);
    });
    svg.addEventListener("pointermove", (event) => {
      if (!drag) return;
      const rect = svg.getBoundingClientRect();
      centerX = drag.centerX - ((event.clientX - drag.x) / rect.width) * (WIDTH / zoom);
      centerY = drag.centerY - ((event.clientY - drag.y) / rect.height) * (HEIGHT / zoom);
      updateView();
    });
    svg.addEventListener("pointerup", () => { drag = null; });
    svg.addEventListener("pointercancel", () => { drag = null; });
    svg.addEventListener("wheel", (event) => {
      event.preventDefault();
      changeZoom(event.deltaY < 0 ? 1.15 : 1 / 1.15);
    }, { passive: false });

    const zoomInButton = document.getElementById("map-zoom-in");
    const zoomOutButton = document.getElementById("map-zoom-out");
    if (zoomInButton) zoomInButton.addEventListener("click", () => changeZoom(1.25));
    if (zoomOutButton) zoomOutButton.addEventListener("click", () => changeZoom(1 / 1.25));

    render();
    return {
      selectStation: chooseStation,
      showJourney,
      showStationLines,
      zoomIn: () => changeZoom(1.25),
      zoomOut: () => changeZoom(1 / 1.25),
      reset
    };
  }

  return {
    mount,
    findStation,
    nearestStation,
    planJourney,
    getTransitStops,
    getTransitStop,
    getTransitStopLabel,
    findTransitStop,
    planTransitJourney,
    nearestTransitStops,
    nearestTransitStop,
    getLineLabel,
    stationById,
    lineById
  };
})();
