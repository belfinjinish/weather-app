// A small in-memory cache with an expiry time, so repeated requests for the same city
// are answered instantly instead of asking Open-Meteo again. It empties when the server restarts.

function createCache({ ttlMs, maxEntries = 200 }) {
  const entries = new Map();   // key -> { value, expires }; a Map remembers insertion order

  return {
    get(key) {
      const hit = entries.get(key);
      if (!hit) return undefined;
      if (Date.now() > hit.expires) {
        entries.delete(key);
        return undefined;
      }
      return hit.value;
    },
    set(key, value) {
      entries.delete(key);   // re-inserting moves the key to the end (newest)
      entries.set(key, { value, expires: Date.now() + ttlMs });
      if (entries.size > maxEntries) entries.delete(entries.keys().next().value);   // drop the oldest
    },
  };
}

module.exports = { createCache };
