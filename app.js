const CAIRO_VIEWBOX = "31.10,29.75,31.55,30.25";

const LOCAL_ALIASES = {
  "cs modern": { name: "Modern Academy (Computer Science)", lat: 29.9697, lon: 31.2769 },
  "modern academy": { name: "Modern Academy in Maadi", lat: 29.9697, lon: 31.2769 }
};

function pinLocationOnMap(lat, lon, label) {
  const latitude = Number(lat);
  const longitude = Number(lon);
  if (Number.isNaN(latitude) || Number.isNaN(longitude)) return;

  const pinEl = document.getElementById("map-pin");
  const pinLabel = document.getElementById("pin-label");
  const coordsEl = document.getElementById("map-coords");

  pinLabel.textContent = label;
  pinEl.classList.remove("hidden");
  coordsEl.textContent = `${latitude.toFixed(4)}, ${longitude.toFixed(4)}`;

  window.masarDestination = { label, lat: latitude, lon: longitude };
}

async function searchDestination(rawQuery) {
  const query = rawQuery.trim();
  const resultsEl = document.getElementById("place-results");
  resultsEl.innerHTML = "";
  resultsEl.classList.add("hidden");

  if (!query) return;

  const alias = LOCAL_ALIASES[query.toLowerCase()];
  if (alias) {
    pinLocationOnMap(alias.lat, alias.lon, alias.name);
    return;
  }

  const url =
    `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&countrycodes=eg` +
    `&viewbox=${CAIRO_VIEWBOX}&bounded=1&q=${encodeURIComponent(query)}`;

  try {
    const res = await fetch(url, { headers: { Accept: "application/json" } });
    const places = await res.json();

    if (!Array.isArray(places) || !places.length) {
      resultsEl.textContent = "No matching place found in Cairo.";
      resultsEl.classList.remove("hidden");
      return;
    }

    pinLocationOnMap(places[0].lat, places[0].lon, places[0].display_name);

    places.forEach((place) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "place-option";
      btn.textContent = place.display_name;
      btn.addEventListener("click", () => {
        document.getElementById("dest-input").value = place.display_name;
        pinLocationOnMap(place.lat, place.lon, place.display_name);
        resultsEl.classList.add("hidden");
      });
      resultsEl.appendChild(btn);
    });

    resultsEl.classList.remove("hidden");
  } catch (_) {
    resultsEl.textContent = "Could not look up location right now.";
    resultsEl.classList.remove("hidden");
  }
}

function renderSimpleRoutes(routes) {
  const container = document.getElementById("routes-output");
  container.innerHTML = "";

  routes.forEach((route, idx) => {
    const card = document.createElement("article");
    card.className = "route-card";

    card.innerHTML = `
      <div class="route-top">
        <div class="route-meta">
          <span class="route-title">${route.label}</span>
          <span class="route-eta">${route.etaMinutes} min</span>
        </div>
        <button type="button" class="btn-save" data-route-index="${idx}">Save Trip</button>
      </div>
      <ol class="simple-steps">
        ${route.steps.map((step) => `<li>${step}</li>`).join("")}
      </ol>
    `;

    card.querySelector(".btn-save").addEventListener("click", (event) => {
      const saved = JSON.parse(localStorage.getItem("masar_saved_trips") || "[]");
      saved.push({ ...route, savedAt: new Date().toISOString() });
      localStorage.setItem("masar_saved_trips", JSON.stringify(saved));
      event.currentTarget.textContent = "Saved";
    });

    container.appendChild(card);
  });
}

function buildSampleRoutes(startName, destName) {
  return [
    {
      label: "Simplest Route",
      etaMinutes: 38,
      steps: [
        `Take Metro from ${startName} toward your direction`,
        "Walk to Public Bus #70 (or nearest main road stop)",
        `Take a Microbus along the main corridor to ${destName}`
      ]
    },
    {
      label: "Fastest Road + Metro Mix",
      etaMinutes: 31,
      steps: [
        `Take a Microbus from ${startName} to the nearest highway junction`,
        `Hop on a direct Microbus or Public Bus toward ${destName}`
      ]
    }
  ];
}

const METRO_LINES = {
  L1: {
    name: "Line 1",
    color: "#3b82f6",
    stations: [
      "Helwan", "Ain Helwan", "Capital University", "Wadi Hof", "Hadayek Helwan",
      "El-Maasara", "Tora El-Asmant", "Kozzika", "Tora El-Balad", "Sakanat El-Maadi",
      "Maadi", "Hadayek El-Maadi", "Dar El-Salam", "El-Zahraa", "Mar Girgis",
      "El-Malek El-Saleh", "Al-Sayeda Zeinab", "Saad Zaghloul", "Sadat",
      "Nasser", "Orabi", "Al-Shohadaa", "Ghamra", "El-Demerdash",
      "Manshiet El-Sadr", "Kobri El-Qobba", "Hammamat El-Qobba", "Saray El-Qobba",
      "Hadayeq El-Zaitoun", "Helmeyet El-Zaitoun", "El-Matareyya", "Ain Shams",
      "Ezbet El-Nakhl", "El-Marg", "New El-Marg"
    ]
  },
  L2: {
    name: "Line 2",
    color: "#ef4444",
    stations: [
      "El-Mounib", "Sakiat Mekky", "Omm El-Masryeen", "Giza", "Faisal",
      "Cairo University", "Bohooth", "Dokki", "Opera", "Sadat",
      "Mohamed Naguib", "Attaba", "Al-Shohadaa", "Massara", "Rod El-Farag",
      "St. Teresa", "El-Khalafawy", "El-Mezallat", "Kolleyyet El-Zeraa", "Shubra El-Kheima"
    ]
  },
  L3: {
    name: "Line 3",
    color: "#10b981",
    stations: [
      "Cairo University", "Boulak El Dakrour", "Gamat El Dowal", "Wadi El Nile", "Tawfikia",
      "Kit Kat", "Safaa Hegazy", "Maspero", "Nasser", "Attaba",
      "Bab El Shaaria", "El Geish", "Abdou Pasha", "Abbassia", "Fair Zone",
      "Stadium", "Koleyet El-Banat", "Al-Ahram", "Haroun", "Heliopolis Square",
      "Alf Maskan", "Nadi El-Shams", "El-Nozha", "Hesham Barakat", "Qobaa",
      "Omar Ibn El-Khattab", "El Haykestep", "Adly Mansour"
    ]
  }
};

function buildMetroGraph() {
  const graph = new Map();
  const stationLines = new Map();

  Object.entries(METRO_LINES).forEach(([lineId, line]) => {
    line.stations.forEach((st, i) => {
      if (!stationLines.has(st)) stationLines.set(st, new Set());
      stationLines.get(st).add(lineId);

      if (!graph.has(st)) graph.set(st, []);
      if (i > 0) graph.get(st).push({ to: line.stations[i - 1], line: lineId });
      if (i < line.stations.length - 1) graph.get(st).push({ to: line.stations[i + 1], line: lineId });
    });
  });

  return { graph, stationLines };
}

function findShortestMetroPath(start, goal, graph) {
  if (start === goal) return [{ station: start, line: null }];
  const queue = [[{ station: start, line: null }]];
  const visited = new Set([start]);

  while (queue.length) {
    const path = queue.shift();
    const current = path[path.length - 1].station;

    for (const edge of graph.get(current) || []) {
      if (visited.has(edge.to)) continue;
      visited.add(edge.to);
      const nextPath = [...path, { station: edge.to, line: edge.line }];
      if (edge.to === goal) return nextPath;
      queue.push(nextPath);
    }
  }
  return [];
}

function getTransferStations(path) {
  const transfers = new Set();
  for (let i = 1; i < path.length - 1; i++) {
    const prevLine = path[i].line;
    const nextLine = path[i + 1].line;
    if (prevLine && nextLine && prevLine !== nextLine) {
      transfers.add(path[i].station);
    }
  }
  return transfers;
}

function initMetroUI() {
  const startSelect = document.getElementById("metro-start");
  const endSelect = document.getElementById("metro-end");
  const diagramEl = document.getElementById("metro-diagram");
  const { graph, stationLines } = buildMetroGraph();

  const allStations = [...stationLines.keys()].sort();
  allStations.forEach((st) => {
    startSelect.add(new Option(st, st));
    endSelect.add(new Option(st, st));
  });
  startSelect.value = "Maadi";
  endSelect.value = "Attaba";

  diagramEl.innerHTML = "";
  Object.entries(METRO_LINES).forEach(([lineId, line]) => {
    const track = document.createElement("div");
    track.className = "metro-line-track";
    track.style.setProperty("--line-color", line.color);

    const heading = document.createElement("div");
    heading.className = "metro-line-label";
    heading.textContent = line.name;
    track.appendChild(heading);

    const chips = document.createElement("div");
    chips.className = "metro-station-chips";

    line.stations.forEach((st) => {
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = "station-chip";
      chip.dataset.station = st;
      chip.textContent = st;
      chip.addEventListener("click", () => {
        startSelect.value = st;
      });
      chips.appendChild(chip);
    });

    track.appendChild(chips);
    diagramEl.appendChild(track);
  });

  document.getElementById("highlight-route-btn").addEventListener("click", () => {
    const start = startSelect.value;
    const goal = endSelect.value;
    const path = findShortestMetroPath(start, goal, graph);
    const transfers = getTransferStations(path);
    const activeSet = new Set(path.map((p) => p.station));

    document.querySelectorAll(".station-chip").forEach((chip) => {
      const st = chip.dataset.station;
      chip.classList.toggle("is-highlighted", activeSet.has(st));
      chip.classList.toggle("is-transfer", transfers.has(st));
    });

    const hops = Math.max(0, path.length - 1);
    const minMinutes = hops * 1;
    const maxMinutes = hops * 2;
    const transferList = [...transfers];

    const resultBox = document.getElementById("metro-result-box");
    resultBox.classList.remove("hidden");
    resultBox.innerHTML = `
      <div><strong>${hops}</strong> station${hops === 1 ? "" : "s"} to ride</div>
      <div><strong>Est. time:</strong> ${minMinutes}–${maxMinutes} min</div>
      <div><strong>Change lines at:</strong> ${transferList.length ? transferList.join(", ") : "None (direct)"}</div>
    `;
  });
}

document.addEventListener("DOMContentLoaded", () => {
  const destInput = document.getElementById("dest-input");
  destInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      searchDestination(destInput.value);
    }
  });

  document.getElementById("search-place-btn").addEventListener("click", () => {
    searchDestination(destInput.value);
  });

  document.getElementById("find-routes-btn").addEventListener("click", () => {
    const startText = document.getElementById("start-input").value.trim() || "Start";
    const destText =
      window.masarDestination?.label ||
      document.getElementById("dest-input").value.trim() ||
      "Destination";
    renderSimpleRoutes(buildSampleRoutes(startText, destText));
  });

  initMetroUI();
});
