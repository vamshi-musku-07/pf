import * as Location from "expo-location";

const FRESH_MS = 2 * 60 * 1000;
const FIX_TIMEOUT_MS = 8000;

let cached = null; // { coords: { lat, lng }, at }
let inflight = null;

const toCoords = (pos) =>
  pos?.coords && Number.isFinite(pos.coords.latitude) && Number.isFinite(pos.coords.longitude)
    ? { lat: pos.coords.latitude, lng: pos.coords.longitude }
    : null;

const withTimeout = (promise, ms) =>
  Promise.race([promise, new Promise((resolve) => setTimeout(() => resolve(null), ms))]);

const permission = async (prompt) => {
  try {
    const current = await Location.getForegroundPermissionsAsync();
    if (current.status === "granted") return true;
    if (!prompt || current.canAskAgain === false) return false;
    const asked = await Location.requestForegroundPermissionsAsync();
    return asked.status === "granted";
  } catch {
    return false;
  }
};

/**
 * The device's live position. A fresh GPS fix is taken when the cached one is older than ~2 minutes,
 * falling back to the last known position if the fix is slow. `prompt` asks for permission when needed.
 */
export const getLiveLocation = async ({ prompt = true } = {}) => {
  if (cached && Date.now() - cached.at < FRESH_MS) return { granted: true, coords: cached.coords };
  const granted = await permission(prompt);
  if (!granted) return { granted: false, coords: null };
  if (!inflight) {
    inflight = (async () => {
      try {
        const fresh = toCoords(
          await withTimeout(Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }), FIX_TIMEOUT_MS),
        );
        const coords = fresh || toCoords(await Location.getLastKnownPositionAsync({ maxAge: 30 * 60 * 1000 }));
        if (coords) cached = { coords, at: Date.now() };
        return coords;
      } catch {
        return cached?.coords || null;
      } finally {
        inflight = null;
      }
    })();
  }
  return { granted: true, coords: await inflight };
};

/**
 * Location for an AI request without prompting and without waiting on GPS: only when permission
 * was already given. A stale fix is returned at once while a fresh one is taken in the background.
 */
export const locationHint = async () => {
  if (cached && Date.now() - cached.at < FRESH_MS) return cached.coords;
  if (!(await permission(false))) return null;
  getLiveLocation({ prompt: false }).catch(() => {});
  if (cached) return cached.coords;
  try {
    return toCoords(await Location.getLastKnownPositionAsync({ maxAge: 30 * 60 * 1000 }));
  } catch {
    return null;
  }
};

/** Last known fix (any age) without touching the GPS. */
export const cachedLocation = () => cached?.coords || null;

const NEAR_ME = /\b(near|nearby|around|close to|closest|nearest)\s*(me|here|by)?\b|\bnear\s?by\b|\bwhere can i play\b/i;
const NEEDS_PLACE = /\b(courts?|venues?|turfs?|grounds?|events?|parties|party|happening|things to do|plans? tonight|what'?s on)\b/i;

/** True when a message is about places or events around the user, so it's worth asking for location. */
export const wantsLocation = (text = "") => NEAR_ME.test(text) || NEEDS_PLACE.test(text);
