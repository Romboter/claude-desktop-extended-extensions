// Tell Claude Extended whether this extension works on the live page: "ok", "degraded" or "broken".
// Sends only changes; does nothing on a core without cdx.health.
var lastHealth = "ok";
export function reportHealth(name, state, reason) {
  if (state === lastHealth || !window.cdx || typeof window.cdx.health !== "function") return;
  lastHealth = state;
  try { Promise.resolve(window.cdx.health(name, state, reason)).then(null, function () {}); } catch (e) {}
}
