const MASAR_STORAGE = {
  KEYS: {
    STEP_FREE: "masar_step_free",
    SORT: "masar_sort",
    SAVED_TRIPS: "masar_saved_trips"
  },

  getStepFree() {
    return localStorage.getItem(this.KEYS.STEP_FREE) === "true";
  },

  setStepFree(value) {
    localStorage.setItem(this.KEYS.STEP_FREE, String(Boolean(value)));
  },

  getSort() {
    return localStorage.getItem(this.KEYS.SORT) || "duration";
  },

  setSort(value) {
    localStorage.setItem(this.KEYS.SORT, value);
  },

  getSavedTrips() {
    try {
      return JSON.parse(localStorage.getItem(this.KEYS.SAVED_TRIPS)) || [];
    } catch {
      return [];
    }
  },

  toggleSavedTrip(trip) {
    const current = this.getSavedTrips();
    const key = `${trip.origin}::${trip.destination}`;
    const exists = current.some((item) => `${item.origin}::${item.destination}` === key);

    const updated = exists
      ? current.filter((item) => `${item.origin}::${item.destination}` !== key)
      : [...current, { origin: trip.origin, destination: trip.destination }];

    localStorage.setItem(this.KEYS.SAVED_TRIPS, JSON.stringify(updated));
    return !exists;
  }
};