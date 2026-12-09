import AsyncStorage from "@react-native-async-storage/async-storage";
import Constants from "expo-constants";
import * as Location from "expo-location";
import { Linking, Platform } from "react-native";

const GPS_TIMEOUT_MS = 6000;
const GEOCODE_TIMEOUT_MS = 4000;
const CACHE_KEY = "@playflash/courts_device_location_v1";

/** Nearby results stay inside this radius. A chosen city ignores it. */
export const NEARBY_RADIUS_KM = 12;

export function normalizePlace(location) {
  if (!location || typeof location !== "object") return null;
  const primary = String(location.primary || location.city || location.label || "").trim();
  if (!primary) return null;
  const lat = Number(location.latitude);
  const lng = Number(location.longitude);
  const hasPoint = Number.isFinite(lat) && Number.isFinite(lng);
  const mode = location.mode === "city" ? "city" : location.mode === "gps" ? "gps" : hasPoint ? "gps" : "city";
  return {
    mode,
    label: String(location.label || primary).trim(),
    primary,
    secondary: String(location.secondary || (mode === "city" ? "India" : "")).trim(),
    city: String(location.city || (mode === "city" ? primary : "")).trim(),
    region: String(location.region || "").trim(),
    country: String(location.country || "").trim(),
    latitude: mode === "city" || !hasPoint ? null : lat,
    longitude: mode === "city" || !hasPoint ? null : lng,
  };
}

/** Query for the live catalog. GPS is a radius. A city is the whole city. */
export function catalogQueryFromPlace(place) {
  if (place?.mode === "city") {
    const city = String(place.city || place.primary || "").trim();
    return { mode: "city", city, placeKey: city ? `city:${city.toLowerCase()}` : "" };
  }
  if (
    place?.mode === "gps" &&
    Number.isFinite(place.latitude) &&
    Number.isFinite(place.longitude)
  ) {
    return {
      mode: "gps",
      lat: place.latitude,
      lng: place.longitude,
      radiusKm: NEARBY_RADIUS_KM,
      placeKey: `gps:${place.latitude.toFixed(2)},${place.longitude.toFixed(2)}`,
    };
  }
  return { mode: "", placeKey: "" };
}

function getGoogleMapsKey() {
  return (
    process.env.EXPO_PUBLIC_GOOGLE_PLACES_API_KEY ||
    process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY ||
    Constants.expoConfig?.extra?.googlePlacesApiKey ||
    Constants.expoConfig?.extra?.googleMapsApiKey ||
    ""
  ).trim();
}

function withTimeout(promise, ms, message) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(message)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

function pickPrimaryName(place) {
  return (
    place?.name ||
    place?.street ||
    place?.district ||
    place?.subregion ||
    place?.city ||
    ""
  );
}

function pickSecondaryLabel(place) {
  if (!place) return "";
  const city = place.city || place.subregion || place.district || "";
  const region = place.region || "";
  if (city && region && city !== region) return `${city}, ${region}`;
  if (city) return city;
  if (region) return region;
  return place.country || "";
}

function buildLocationLabel(place) {
  const primary = pickPrimaryName(place);
  const secondary = pickSecondaryLabel(place);
  if (primary && secondary) return `${primary}, ${secondary}`;
  return primary || secondary || null;
}

function componentMap(components = []) {
  const map = {};
  for (const c of components) {
    for (const type of c.types || []) {
      if (!map[type]) map[type] = c.long_name;
    }
  }
  return map;
}

function placeFromGoogleResult(result) {
  const c = componentMap(result?.address_components);
  const primary =
    c.premise ||
    c.establishment ||
    c.point_of_interest ||
    c.neighborhood ||
    c.sublocality_level_1 ||
    c.sublocality ||
    c.route ||
    c.locality ||
    result?.formatted_address?.split(",")?.[0] ||
    "";
  const city =
    c.locality || c.administrative_area_level_2 || c.sublocality || "";
  const region = c.administrative_area_level_1 || "";
  const country = c.country || "";
  return {
    name: primary,
    city,
    region,
    country,
    district: c.sublocality || c.neighborhood || "",
    subregion: c.sublocality || "",
  };
}

function toResolved(place, latitude, longitude) {
  const primary = pickPrimaryName(place) || "Current location";
  const secondary = pickSecondaryLabel(place) || "Near you";
  const label = buildLocationLabel(place) || primary;
  return {
    label,
    primary,
    secondary,
    city: place?.city || place?.subregion || place?.district || "",
    region: place?.region || "",
    country: place?.country || "",
    latitude,
    longitude,
    mode: "gps",
  };
}

async function reverseGeocodeGoogle(latitude, longitude) {
  const key = getGoogleMapsKey();
  if (!key) return null;

  const url =
    `https://maps.googleapis.com/maps/api/geocode/json` +
    `?latlng=${latitude},${longitude}&key=${encodeURIComponent(key)}` +
    `&result_type=street_address|premise|neighborhood|sublocality|locality`;

  const response = await withTimeout(
    fetch(url),
    GEOCODE_TIMEOUT_MS,
    "Geocoding timed out"
  );
  const data = await response.json();
  if (data.status !== "OK" || !data.results?.length) {
    return null;
  }
  return placeFromGoogleResult(data.results[0]);
}

async function reverseGeocodeExpo(latitude, longitude) {
  try {
    const places = await withTimeout(
      Location.reverseGeocodeAsync({ latitude, longitude }),
      GEOCODE_TIMEOUT_MS,
      "Reverse geocode timed out"
    );
    return places?.[0] || null;
  } catch {
    return null;
  }
}

async function reverseGeocodeFast(latitude, longitude) {
  const tasks = [];
  if (getGoogleMapsKey()) {
    tasks.push(reverseGeocodeGoogle(latitude, longitude));
  }
  tasks.push(reverseGeocodeExpo(latitude, longitude));

  // First successful result wins
  const results = await Promise.allSettled(tasks);
  for (const result of results) {
    if (result.status === "fulfilled" && result.value) return result.value;
  }
  return null;
}

export async function getCachedDeviceLocation() {
  try {
    const raw = await AsyncStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    return normalizePlace(JSON.parse(raw));
  } catch {
    return null;
  }
}

export async function setCachedDeviceLocation(location) {
  try {
    if (!location) return;
    await AsyncStorage.setItem(CACHE_KEY, JSON.stringify(location));
  } catch {
    // ignore
  }
}

export async function getLocationPermissionStatus() {
  const permission = await Location.getForegroundPermissionsAsync();
  let servicesEnabled = true;
  try {
    servicesEnabled = await Location.hasServicesEnabledAsync();
  } catch {
    servicesEnabled = true;
  }

  return {
    granted: permission.status === "granted",
    canAskAgain: permission.canAskAgain !== false,
    status: permission.status,
    servicesEnabled,
  };
}

async function readCoordinates({ promptEnableServices = false } = {}) {
  try {
    const last = await Location.getLastKnownPositionAsync({
      maxAge: 1000 * 60 * 30,
      requiredAccuracy: 1000,
    });
    if (last?.coords) return { ...last.coords, fromCache: true };
  } catch {
    // ignore
  }

  const current = await withTimeout(
    Location.getCurrentPositionAsync({
      accuracy: Location.Accuracy.Balanced,
      // When user taps Allow, Android may show the system "turn on location" dialog
      mayShowUserSettingsDialog: promptEnableServices,
    }),
    GPS_TIMEOUT_MS,
    "Getting GPS timed out. Move outdoors or check location settings."
  );
  return { ...current.coords, fromCache: false };
}

/**
 * Ask OS to enable location services via in-app system dialogs only.
 * Avoids auto-opening Settings (that often recreates Expo Go and crashes it).
 */
export async function promptEnableLocationServices() {
  let servicesEnabled = true;
  try {
    servicesEnabled = await Location.hasServicesEnabledAsync();
  } catch {
    servicesEnabled = true;
  }
  if (servicesEnabled) return true;

  if (Platform.OS === "android") {
    try {
      // Native "Turn on location" dialog — stays inside Expo Go
      await Location.enableNetworkProviderAsync();
    } catch {
      // Leave Settings to the explicit "Open settings" button
    }
  }

  try {
    return await Location.hasServicesEnabledAsync();
  } catch {
    return false;
  }
}

/**
 * Full Allow flow: request permission → enable GPS if off → resolve place.
 */
export async function enableAndResolveLocation() {
  const permission = await Location.requestForegroundPermissionsAsync();
  if (permission.status !== "granted") {
    return {
      ok: false,
      reason:
        permission.canAskAgain === false ? "permission_blocked" : "permission_denied",
      location: null,
    };
  }

  let servicesEnabled = true;
  try {
    servicesEnabled = await Location.hasServicesEnabledAsync();
  } catch {
    servicesEnabled = true;
  }

  if (!servicesEnabled) {
    await promptEnableLocationServices();
    try {
      servicesEnabled = await Location.hasServicesEnabledAsync();
    } catch {
      servicesEnabled = false;
    }
  }

  if (!servicesEnabled) {
    return { ok: false, reason: "services_off", location: null };
  }

  try {
    const coords = await readCoordinates({ promptEnableServices: true });
    const place = await reverseGeocodeFast(coords.latitude, coords.longitude);
    const location = toResolved(place, coords.latitude, coords.longitude);
    return { ok: true, reason: null, location };
  } catch (error) {
    return {
      ok: false,
      reason: "gps_failed",
      location: null,
      message: error?.message,
    };
  }
}

/**
 * Request permission, read GPS, reverse-geocode (Google + Expo race).
 */
export async function resolveDeviceLocation({
  requestPermission = true,
  promptEnableServices = false,
} = {}) {
  const current = await Location.getForegroundPermissionsAsync();
  let status = current.status;

  if (status !== "granted" && requestPermission) {
    const asked = await Location.requestForegroundPermissionsAsync();
    status = asked.status;
  }

  if (status !== "granted") {
    return null;
  }

  if (promptEnableServices) {
    await promptEnableLocationServices();
  }

  const coords = await readCoordinates({ promptEnableServices });
  const { latitude, longitude } = coords;

  const place = await reverseGeocodeFast(latitude, longitude);
  return toResolved(place, latitude, longitude);
}

export async function openDeviceLocationSettings() {
  if (Platform.OS === "ios") {
    await Linking.openURL("app-settings:");
    return;
  }
  try {
    await Linking.sendIntent("android.settings.LOCATION_SOURCE_SETTINGS");
  } catch {
    await Linking.openSettings();
  }
}
