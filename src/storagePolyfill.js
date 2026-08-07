// Marginalia expects a host-provided `window.storage.get/set` bridge (as in
// the Claude Artifacts runtime). Outside that host, fall back to localStorage
// so the app is still usable standalone.
if (!window.storage || typeof window.storage.get !== "function") {
  window.storage = {
    async get(key) {
      const value = localStorage.getItem(key);
      return value === null ? null : { value };
    },
    async set(key, value) {
      localStorage.setItem(key, value);
      return true;
    },
  };
}
