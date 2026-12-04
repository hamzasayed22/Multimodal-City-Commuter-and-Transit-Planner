const MASAR_CAIRO_MAP = (() => {
  const WIDTH = 1720;
  const HEIGHT = 1100;
  const stations = CAIRO_METRO_DATA.stations;
  const stationById = new Map(stations.map((station) => [station.id, station]));
  const lineById = new Map(CAIRO_METRO_DATA.lines.map((line) => [line.id, line]));
  const busStopById = new Map(CAIRO_BUS_DATA.stops.map((stop) => [stop.id, stop]));
  const busRouteById = new Map(CAIRO_BUS_DATA.routes.map((route) => [route.id, route]));
  const busRoutesByStop = new Map();
  const transitGraphs = new Map();
  const MAX_ACCESS_WALK_KM = 2.5;
  const MAX_ACCESS_STOPS = 12;
  // Extension lines (e.g. the LRT) are projected with the core metro scale, so the
  // original network keeps its shape and the extension continues past its east edge.
  const coreStations = stations.filter((station) =>
    station.lines.some((id) => !(lineById.get(id) || {}).extension));
  const BOUNDS = coreStations.reduce(
    (bounds, station) => ({
      minLat: Math.min(bounds.minLat, station.lat),
      maxLat: Math.max(bounds.maxLat, station.lat),
      minLon: Math.min(bounds.minLon, station.lon),
      maxLon: Math.max(bounds.maxLon, station.lon)
    }),
    { minLat: Infinity, maxLat: -Infinity, minLon: Infinity, maxLon: -Infinity }
  );
  const LAT_PADDING = (BOUNDS.maxLat - BOUNDS.minLat) * 0.04;
  const LON_PADDING = (BOUNDS.maxLon - BOUNDS.minLon) * 0.04;
  BOUNDS.minLat -= LAT_PADDING;
  BOUNDS.maxLat += LAT_PADDING;
  BOUNDS.minLon -= LON_PADDING;
  BOUNDS.maxLon += LON_PADDING;
  const projectX = (lon) =>
    34 + ((lon - BOUNDS.minLon) / (BOUNDS.maxLon - BOUNDS.minLon)) * (WIDTH - 68);
  const WORLD_WIDTH = Math.max(WIDTH, Math.ceil(Math.max(...stations.map((station) => projectX(station.lon))) + 120));
  const MIN_ZOOM = Math.min(1, WIDTH / WORLD_WIDTH);

  CAIRO_BUS_DATA.patterns.forEach((pattern) => {
    pattern.stopIds.forEach((rawStopId) => {
      const stopId = `BUS_${rawStopId}`;
      if (!busRoutesByStop.has(stopId)) busRoutesByStop.set(stopId, new Set());
      busRoutesByStop.get(stopId).add(pattern.routeId);
    });
  });

  function project(lat, lon) {
    return {
      x: 34 + ((lon - BOUNDS.minLon) / (BOUNDS.maxLon - BOUNDS.minLon)) * (WIDTH - 68),
      y: 34 + ((BOUNDS.maxLat - lat) / (BOUNDS.maxLat - BOUNDS.minLat)) * (HEIGHT - 68)
    };
  }

  // The Central Capital LRT is displayed as a clean north-to-south schematic
  // branch descending from Adly Mansour, matching the requested map layout.
  // Station coordinates and graph connections remain untouched for routing.
  const LRT_SCHEMATIC_POINTS = {
    // Main LRT trunk: Adly Mansour -> Badr -> Central Capital.
    LRT_obour: [1190, 185],
    LRT_mostakbal: [1180, 255],
    LRT_shorouk: [1170, 325],
    LRT_new_heliopolis: [1160, 395],
    LRT_badr: [1150, 465],
    LRT_robeeki: [1145, 535],
    LRT_capital_gardens: [1140, 605],
    LRT_capital_airport: [1140, 675],
    LRT_arts_culture: [1145, 745],
    LRT_cathedral: [1150, 815],
    LRT_strategic_command: [1160, 885],
    LRT_sports_city: [1170, 955],
    LRT_central_capital: [1180, 1025],

    // City Center branch: leave Badr to the right, then climb north on
    // its own parallel track. This keeps its stations from sitting on top
    // of the main LRT trunk.
    LRT_industrial_park: [1450, 465],
    LRT_knowledge_city: [1450, 365],
    LRT_west_ramadan: [1450, 265],
    LRT_tenth_ramadan: [1560, 185],
    LRT_city_center: [1680, 185]
  };
  const LRT_CITY_BRANCH_STATIONS = new Set([
    "LRT_industrial_park",
    "LRT_knowledge_city",
    "LRT_west_ramadan",
    "LRT_tenth_ramadan",
    "LRT_city_center"
  ]);

  function projectForLine(station, lineId) {
    if (lineId.startsWith("LRT") && LRT_SCHEMATIC_POINTS[station.id]) {
      const [x, y] = LRT_SCHEMATIC_POINTS[station.id];
      return { x, y };
    }
    return project(station.lat, station.lon);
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
    const legend = document.getElementById("metro-legend");
    const mapStatus = document.getElementById("map-status");
    if (!svg || !legend || !mapStatus) return null;

    let zoom = 1;
    let centerX = WIDTH / 2;
    let centerY = HEIGHT / 2;
    let drag = null;
    let selectedStationId = null;
    let routeStationIds = new Set();
    let transferStationIds = new Set();
    let routeStartId = null;
    let routeEndId = null;
    let routeSegments = [];

    function render() {
      const shapeMarkup = CAIRO_METRO_DATA.lines.map((line) => {
        const points = line.id.startsWith("LRT")
          ? line.stationIds.map((stationId) => {
              const station = stationById.get(stationId);
              const point = projectForLine(station, line.id);
              return `${point.x.toFixed(1)},${point.y.toFixed(1)}`;
            }).join(" ")
          : line.shape.map(([lat, lon]) => {
              const point = project(lat, lon);
              return `${point.x.toFixed(1)},${point.y.toFixed(1)}`;
            }).join(" ");
        return `<polyline class="metro-line-halo" points="${points}" />
                <polyline class="metro-line" points="${points}" stroke="${line.color}" />`;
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
        return `<polyline class="metro-route-highlight-halo" points="${pointList}" />
                <polyline class="metro-route-highlight" points="${pointList}" stroke="#45d9e8" />`;
      }).join("");

      const stationMarkup = stations.map((station, index) => {
        const point = LRT_CITY_BRANCH_STATIONS.has(station.id)
          ? projectForLine(station, "LRT_CITY")
          : station.lines.includes("LRT") && station.id !== "M3_adly_mansour"
            ? projectForLine(station, "LRT")
            : project(station.lat, station.lon);
        const branchLabelOffsets = {
          LRT_industrial_park: { x: 18, y: 5, right: true },
          LRT_knowledge_city: { x: 18, y: 5, right: true },
          LRT_west_ramadan: { x: 18, y: 5, right: true },
          LRT_tenth_ramadan: { x: 0, y: -17, right: false },
          LRT_city_center: { x: 18, y: 5, right: true }
        };
        const branchLabel = branchLabelOffsets[station.id];
        const labelRight = branchLabel ? branchLabel.right : index % 2 === 0;
        const labelX = point.x + (branchLabel ? branchLabel.x : labelRight ? 14 : -14);
        const labelY = point.y + (branchLabel ? branchLabel.y : ((index % 3) - 1) * 3);
        const classes = [
          "map-station",
          station.lines.length > 1 ? "is-interchange" : "",
          selectedStationId === station.id ? "is-selected" : "",
          routeStationIds.has(station.id) ? "is-route" : "",
          transferStationIds.has(station.id) ? "is-transfer" : "",
          routeStartId === station.id ? "is-route-start" : "",
          routeEndId === station.id ? "is-route-end" : ""
        ].filter(Boolean).join(" ");
        return `<g class="${classes}" data-station-id="${station.id}" role="button" tabindex="0"
                    aria-label="${station.name}; lines ${station.lines.join(", ") || "not in route feed"}">
                  <title>${station.name} · ${station.lines.join(", ")}</title>
                  <circle class="station-hit" cx="${point.x.toFixed(1)}" cy="${point.y.toFixed(1)}" r="17" />
                  ${station.lines.length > 1
                    ? `<rect class="station-interchange" x="${(point.x - 6).toFixed(1)}" y="${(point.y - 6).toFixed(1)}" width="12" height="12" transform="rotate(45 ${point.x.toFixed(1)} ${point.y.toFixed(1)})" />`
                    : `<circle class="station-dot" cx="${point.x.toFixed(1)}" cy="${point.y.toFixed(1)}" r="5.5" />`}
                  <text class="station-label${labelRight ? " label-right" : " label-left"}"
                        x="${labelX.toFixed(1)}" y="${labelY.toFixed(1)}">${station.name}</text>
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

      legend.innerHTML = CAIRO_METRO_DATA.lines.filter((line) => line.id !== "LRT_CITY").map((line) =>
        `<span class="metro-legend-item" data-line-id="${line.id}" role="button" tabindex="0" title="Show ${line.id} on the map"><i style="--line-color:${line.color}"></i>
          <strong>${getLineLabel(line)}</strong></span>`
      ).join("");

      mapStatus.textContent = `${stations.length} Metro stations · Select stations on the map or use the station lists above.`;
      updateView();
    }

    function updateView() {
      const width = WIDTH / zoom;
      const height = HEIGHT / zoom;
      const clampCenter = (center, size, world) =>
        size >= world ? world / 2 : Math.max(size / 2, Math.min(world - size / 2, center));
      centerX = clampCenter(centerX, width, WORLD_WIDTH);
      centerY = clampCenter(centerY, height, HEIGHT);
      const x = centerX - width / 2;
      const y = centerY - height / 2;
      svg.setAttribute("viewBox", `${x} ${y} ${width} ${height}`);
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
      routeSegments = journey.segments;
      transferStationIds = new Set();
      for (let index = 1; index < journey.segments.length; index += 1) {
        if (journey.segments[index - 1].lineId !== journey.segments[index].lineId) {
          transferStationIds.add(journey.segments[index].fromId);
        }
      }
      routeStartId = journey.stationIds[0];
      routeEndId = journey.stationIds[journey.stationIds.length - 1];
      selectedStationId = null;
      const routePoints = journey.stationIds.map((id) => {
        const station = stationById.get(id);
        return project(station.lat, station.lon);
      });
      const minX = Math.min(...routePoints.map((point) => point.x));
      const maxX = Math.max(...routePoints.map((point) => point.x));
      const minY = Math.min(...routePoints.map((point) => point.y));
      const maxY = Math.max(...routePoints.map((point) => point.y));
      const routeWidth = Math.max(80, maxX - minX);
      const routeHeight = Math.max(80, maxY - minY);
      zoom = Math.max(MIN_ZOOM, Math.min(5, (WIDTH * 0.82) / routeWidth, (HEIGHT * 0.82) / routeHeight));
      centerX = (minX + maxX) / 2;
      centerY = (minY + maxY) / 2;
      render();
      mapStatus.textContent = `Route highlighted: ${stationById.get(routeStartId).name} to ${stationById.get(routeEndId).name}. Transfer stations are highlighted differently.`;
    }

    function focusLine(lineId) {
      const line = lineById.get(lineId);
      if (!line) return;
      const points = line.id.startsWith("LRT")
        ? line.stationIds.map((stationId) => projectForLine(stationById.get(stationId), line.id))
        : line.shape.map(([lat, lon]) => project(lat, lon));
      const minX = Math.min(...points.map((point) => point.x));
      const maxX = Math.max(...points.map((point) => point.x));
      const minY = Math.min(...points.map((point) => point.y));
      const maxY = Math.max(...points.map((point) => point.y));
      zoom = Math.max(MIN_ZOOM, Math.min(5, (WIDTH * 0.85) / Math.max(80, maxX - minX), (HEIGHT * 0.85) / Math.max(80, maxY - minY)));
      centerX = (minX + maxX) / 2;
      centerY = (minY + maxY) / 2;
      render();
      mapStatus.textContent = `${getLineLabel(line)} · ${line.stationIds.length} stations`;
    }
    legend.addEventListener("click", (event) => {
      const item = event.target.closest("[data-line-id]");
      if (item) focusLine(item.dataset.lineId);
    });
    legend.addEventListener("keydown", (event) => {
      const item = event.target.closest("[data-line-id]");
      if (item && (event.key === "Enter" || event.key === " ")) {
        event.preventDefault();
        focusLine(item.dataset.lineId);
      }
    });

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

    document.getElementById("map-zoom-in").addEventListener("click", () => {
      zoom = Math.min(6, zoom * 1.4);
      render();
    });
    document.getElementById("map-zoom-out").addEventListener("click", () => {
      zoom = Math.max(MIN_ZOOM, zoom / 1.4);
      render();
    });
    document.getElementById("map-reset").addEventListener("click", () => {
      zoom = 1;
      centerX = WIDTH / 2;
      centerY = HEIGHT / 2;
      render();
    });
    render();
    return { selectStation: chooseStation, showJourney };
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
