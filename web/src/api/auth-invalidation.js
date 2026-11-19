const storageKey = "yingmo.auth-invalidation";
const broadcastReasons = new Set(["LOGOUT", "LOGOUT_ALL", "SESSION_REVOKED", "PASSWORD_RESET"]);

export function publishAuthInvalidation(reason) {
  if (!broadcastReasons.has(reason)) return;
  try {
    globalThis.localStorage.setItem(storageKey, JSON.stringify({
      version: 1,
      reason,
      occurred_at: Date.now(),
    }));
    globalThis.localStorage.removeItem(storageKey);
  } catch {
    // The current tab can still sign out when storage is unavailable.
  }
}

export function readAuthInvalidation(event) {
  if (event.key !== storageKey || !event.newValue) return null;
  try {
    const { version, reason } = JSON.parse(event.newValue);
    return version === 1 && broadcastReasons.has(reason) ? reason : null;
  } catch {
    return null;
  }
}
