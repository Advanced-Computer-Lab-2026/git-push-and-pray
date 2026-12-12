// Short-lived cache of signed-in users, so `authenticate` does not make a database round trip
// (300 ms or more to Atlas) on every API request. A page load fires several requests at once;
// they share one lookup. Any write to the users collection through the User model clears the
// cache (hooks in models/User.js), so deactivation and role changes still apply at once.
const TTL_MS = 30_000;
const MAX_ENTRIES = 5000;
const entries = new Map(); // userId -> { expires, promise }

export function getCachedUser(userId, load) {
  const now = Date.now();
  const hit = entries.get(userId);
  if (hit && hit.expires > now) return hit.promise;

  const promise = Promise.resolve(load());
  entries.set(userId, { expires: now + TTL_MS, promise });
  promise.then((user) => { if (!user) entries.delete(userId); }, () => entries.delete(userId));
  if (entries.size > MAX_ENTRIES) entries.delete(entries.keys().next().value);
  return promise;
}

export function clearCachedUsers() {
  entries.clear();
}
