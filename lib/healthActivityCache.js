import AsyncStorage from "@react-native-async-storage/async-storage";

const CACHE_KEY = "cache:health_activity_v1";
const DISABLED_KEY = "health:disabled_v1";
const GAME_STATS_PREFIX = "health:game_stats_v1:";

const reviveDates = (obj) =>
  JSON.parse(JSON.stringify(obj), (k, v) =>
    typeof v === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(v) ? new Date(v) : v,
  );

let memory = null;

export async function readHealthCache() {
  if (memory) return memory;
  try {
    const raw = await AsyncStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    memory = reviveDates(JSON.parse(raw));
    return memory;
  } catch {
    return null;
  }
}

export async function writeHealthCache(data) {
  memory = { ...data, ts: Date.now() };
  try {
    await AsyncStorage.setItem(CACHE_KEY, JSON.stringify(memory));
  } catch {
    /* non-fatal */
  }
}

export async function clearHealthCache() {
  memory = null;
  try {
    await AsyncStorage.removeItem(CACHE_KEY);
  } catch {
    /* non-fatal */
  }
}

export async function isHealthDisabled() {
  try {
    return (await AsyncStorage.getItem(DISABLED_KEY)) === "1";
  } catch {
    return false;
  }
}

export async function setHealthDisabled(disabled) {
  try {
    if (disabled) await AsyncStorage.setItem(DISABLED_KEY, "1");
    else await AsyncStorage.removeItem(DISABLED_KEY);
  } catch {
    /* non-fatal */
  }
}

export async function readGameStats(bookingId) {
  if (!bookingId) return null;
  try {
    const raw = await AsyncStorage.getItem(GAME_STATS_PREFIX + bookingId);
    return raw ? reviveDates(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}

export async function writeGameStats(bookingId, stats) {
  if (!bookingId) return;
  try {
    await AsyncStorage.setItem(GAME_STATS_PREFIX + bookingId, JSON.stringify(stats));
  } catch {
    /* non-fatal */
  }
}
