// Share a short-lived lookup; never silently connect with an obsolete fallback.
function createVersionResolver({ clock = Date.now } = {}) {
  let cached, expires = 0, pending;
  return async function resolve(wa) {
    if (cached && clock() < expires) return cached;
    if (!pending) pending = (async () => {
      const result = await wa.fetchLatestWaWebVersion({ signal: AbortSignal.timeout(10000) });
      if (!result.isLatest || !Array.isArray(result.version) || result.version.length !== 3 || !result.version.every(n => Number.isSafeInteger(n) && n >= 0)) {
        throw new Error('Current WhatsApp version is unavailable.');
      }
      cached = result.version; expires = clock() + 5 * 60000;
      return cached;
    })().finally(() => { pending = undefined; });
    return pending;
  };
}
module.exports = { createVersionResolver, resolveVersion: createVersionResolver() };
