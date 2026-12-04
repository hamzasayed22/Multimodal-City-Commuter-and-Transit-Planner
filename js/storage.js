const MASAR_STORAGE = {
  API_BASE: "user_api/",
  KEYS: {
    SORT: "masar_sort"
  },

  currentUser: null,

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
    if (!res.ok) throw new Error(`Saved trips API returned ${res.status}.`);
    const data = await res.json();
    return data.trips || [];
  },

  async updateSavedTrip(id, label) {
    const res = await fetch(`${this.API_BASE}trips.php`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, label })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || `Saved trips API returned ${res.status}.`);
    return data;
  },

  async getRecentSearches() {
    const res = await fetch(`${this.API_BASE}recent-searches.php`);
    if (!res.ok) throw new Error(`Recent searches API returned ${res.status}.`);
    const data = await res.json();
    return data.searches || [];
  },

  async getQuickPlaces() {
    const res = await fetch(`${this.API_BASE}quick-places.php`);
    if (!res.ok) throw new Error(`Quick places API returned ${res.status}.`);
    const data = await res.json();
    return {
      places: data.places || [],
      customPlaces: data.customPlaces || []
    };
  },

  async saveQuickPlace(place) {
    const res = await fetch(`${this.API_BASE}quick-places.php`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(place)
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || `Quick places API returned ${res.status}.`);
    return data.place;
  },

  async saveCustomQuickPlace(place) {
    const res = await fetch(`${this.API_BASE}quick-places.php`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...place, kind: "custom" })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || `Quick places API returned ${res.status}.`);
    return data.place;
  },

  async deleteQuickPlace(slot) {
    const res = await fetch(`${this.API_BASE}quick-places.php`, {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ slot })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || `Quick places API returned ${res.status}.`);
    return data;
  },

  async deleteCustomQuickPlace(id) {
    const res = await fetch(`${this.API_BASE}quick-places.php`, {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind: "custom", id })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || `Quick places API returned ${res.status}.`);
    return data;
  },

  async recordRecentSearch(search) {
    const res = await fetch(`${this.API_BASE}recent-searches.php`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(search)
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || `Recent searches API returned ${res.status}.`);
    return data;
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
    if (!res.ok) throw new Error(data.error || `Saved trips API returned ${res.status}.`);
    return Boolean(data.saved);
  },

  async logout() {
    await fetch(`${this.API_BASE}logout.php`, { method: "POST" });
    window.location.href = "login.html";
  }
};