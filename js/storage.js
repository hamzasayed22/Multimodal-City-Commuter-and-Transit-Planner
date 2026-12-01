const MASAR_STORAGE = {
  API_BASE: "user_api/",
  KEYS: {
    STEP_FREE: "masar_step_free",
    SORT: "masar_sort"
  },

  currentUser: null,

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

  async fetchCurrentUser() {
    try {
      const res = await fetch(`${this.API_BASE}me.php`);
      if (!res.ok) throw new Error(`User API returned ${res.status}.`);
      const data = await res.json();
      this.currentUser = data.user;
    } catch (error) {
      console.error("Could not load the current user; continuing as a guest.", error);
      this.currentUser = null;
    }
    return this.currentUser;
  },

  async getSavedTrips() {
    if (!this.currentUser) return [];
    const res = await fetch(`${this.API_BASE}trips.php`);
    if (!res.ok) return [];
    const data = await res.json();
    return data.trips || [];
  },

  async toggleSavedTrip(trip) {
    if (!this.currentUser) {
      window.location.href = "login.html";
      return false;
    }
    const res = await fetch(`${this.API_BASE}trips.php`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(trip)
    });
    const data = await res.json();
    return Boolean(data.saved);
  },

  async logout() {
    await fetch(`${this.API_BASE}logout.php`, { method: "POST" });
    window.location.href = "login.html";
  }
};