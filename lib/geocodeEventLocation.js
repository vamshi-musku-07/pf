import AsyncStorage from "@react-native-async-storage/async-storage";

const CACHE_KEY = "@events_geocode_cache_v1";
const API_KEY = process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY;

let memoryCache = null;

async function loadCache() {
  if (memoryCache) return memoryCache;
  try {
    const raw = await AsyncStorage.getItem(CACHE_KEY);
    memoryCache = raw ? JSON.parse(raw) : {};
  } catch {
    memoryCache = {};
  }
  return memoryCache;
}

async function saveCache(cache) {
  memoryCache = cache;
  try {
    await AsyncStorage.setItem(CACHE_KEY, JSON.stringify(cache));
  } catch {
    // ignore
  }
}

/** Pull lat/lng already stored on an event object. */
export function getEventCoords(ev) {
  const c = ev?.coordinates || ev?.coords || ev?.geo || null;
  if (c && Number.isFinite(Number(c.lat)) && Number.isFinite(Number(c.lng))) {
    return { latitude: Number(c.lat), longitude: Number(c.lng) };
  }
  if (c && Number.isFinite(Number(c.latitude)) && Number.isFinite(Number(c.longitude))) {
    return { latitude: Number(c.latitude), longitude: Number(c.longitude) };
  }
  if (Number.isFinite(Number(ev?.latitude)) && Number.isFinite(Number(ev?.longitude))) {
    return { latitude: Number(ev.latitude), longitude: Number(ev.longitude) };
  }
  if (Number.isFinite(Number(ev?.lat)) && Number.isFinite(Number(ev?.lng))) {
    return { latitude: Number(ev.lat), longitude: Number(ev.lng) };
  }
  return null;
}

async function geocodeAddress(address) {
  const q = String(address || "").trim();
  if (!q || !API_KEY) return null;

  const cache = await loadCache();
  const key = q.toLowerCase();
  if (cache[key]?.latitude && cache[key]?.longitude) return cache[key];

  try {
    const url = `https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(q)}&key=${API_KEY}`;
    const res = await fetch(url);
    const data = await res.json();
    const loc = data?.results?.[0]?.geometry?.location;
    if (!loc || !Number.isFinite(loc.lat) || !Number.isFinite(loc.lng)) return null;
    const coords = { latitude: loc.lat, longitude: loc.lng };
    cache[key] = coords;
    await saveCache(cache);
    return coords;
  } catch {
    return null;
  }
}

/**
 * Resolve map coords for a list of events.
 * Prefer stored coordinates; otherwise geocode `location` string via Google Geocoding API.
 */
export async function resolveEventMapPoints(events = []) {
  const out = [];
  for (const ev of events || []) {
    if (!ev) continue;
    let coords = getEventCoords(ev);
    if (!coords && ev.location) {
      // eslint-disable-next-line no-await-in-loop
      coords = await geocodeAddress(ev.location);
    }
    if (!coords) continue;
    out.push({ ...ev, __map: coords });
  }
  return out;
}
