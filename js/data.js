const MASAR_DATA = {
  stops: [
    "Central Station",
    "University Campus",
    "Old Market",
    "River Crossing",
    "Tech Park",
    "City Hospital"
  ],

  quickTrips: [
    { origin: "Central Station", destination: "University Campus" },
    { origin: "Old Market", destination: "City Hospital" },
    { origin: "River Crossing", destination: "Tech Park" },
    { origin: "Central Station", destination: "Old Market" }
  ],

  // Each route uses shape + pattern + code so users never rely on color alone
  routes: [
    {
      id: "r1",
      origin: "Central Station",
      destination: "University Campus",
      durationMin: 24,
      transfers: 1,
      stepFree: true,
      delayMin: 0,
      legs: [
        { mode: "metro", code: "M1", shape: "circle", text: "Board Metro M1 toward North Gate (4 stops)" },
        { mode: "shuttle", code: "S2", shape: "diamond", text: "Transfer at North Gate to Campus Shuttle S2 (6 min)" }
      ]
    },
    {
      id: "r2",
      origin: "Central Station",
      destination: "University Campus",
      durationMin: 31,
      transfers: 0,
      stepFree: true,
      delayMin: 4,
      legs: [
        { mode: "bus", code: "B14", shape: "square", text: "Direct low-floor Bus B14 from Stop A to University Gate" }
      ]
    },
    {
      id: "r3",
      origin: "Central Station",
      destination: "University Campus",
      durationMin: 20,
      transfers: 2,
      stepFree: false,
      delayMin: 0,
      legs: [
        { mode: "metro", code: "M2", shape: "circle", text: "Metro M2 to Bridge Transfer (stairs only at exit)" },
        { mode: "bus", code: "B07", shape: "square", text: "Bus B07 to Campus East" }
      ]
    },
    {
      id: "r4",
      origin: "Old Market",
      destination: "City Hospital",
      durationMin: 18,
      transfers: 0,
      stepFree: true,
      delayMin: 0,
      legs: [
        { mode: "bus", code: "B22", shape: "square", text: "Direct Bus B22 to Hospital Main Entrance" }
      ]
    },
    {
      id: "r5",
      origin: "River Crossing",
      destination: "Tech Park",
      durationMin: 27,
      transfers: 1,
      stepFree: true,
      delayMin: 6,
      legs: [
        { mode: "shuttle", code: "S5", shape: "diamond", text: "River Shuttle S5 to Pier Stop" },
        { mode: "metro", code: "M1", shape: "circle", text: "Metro M1 to Tech Park" }
      ]
    }
  ],

  alerts: [
    {
      id: "a1",
      mode: "bus",
      code: "B14",
      shape: "square",
      title: "4 min delay on Bus B14",
      detail: "Traffic congestion near Old Market junction. Step-free buses remain active."
    },
    {
      id: "a2",
      mode: "shuttle",
      code: "S5",
      shape: "diamond",
      title: "6 min delay on Shuttle S5",
      detail: "Higher boarding demand during peak hours at River Crossing."
    },
    {
      id: "a3",
      mode: "metro",
      code: "M2",
      shape: "circle",
      title: "Elevator maintenance at Bridge Transfer",
      detail: "Use Metro M1 + Shuttle S2 for guaranteed step-free travel."
    }
  ],

  stations: [
    { name: "Central Station", elevatorOk: true, rampOk: true, note: "Elevators active on all platforms." },
    { name: "University Campus", elevatorOk: true, rampOk: true, note: "Step-free access to main gates." },
    { name: "Bridge Transfer", elevatorOk: false, rampOk: true, note: "Main elevator under repair; ramp at west exit." },
    { name: "City Hospital", elevatorOk: true, rampOk: true, note: "Level boarding at hospital stop." }
  ]
};