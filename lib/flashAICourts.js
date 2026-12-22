import * as Location from "expo-location";
import { fetchLiveVenues } from "@/components/courts/courtsApi";
import { presentLiveVenue } from "@/components/courts/playVenue";

const MAX_COURTS = 8;

const toRad = (d) => (d * Math.PI) / 180;

const distanceKm = (a, b) => {
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(h));
};

const currentPosition = async () => {
  const { status } = await Location.requestForegroundPermissionsAsync();
  if (status !== "granted") return { granted: false, coords: null };
  try {
    const pos =
      (await Location.getLastKnownPositionAsync({ maxAge: 10 * 60 * 1000 })) ||
      (await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }));
    return { granted: true, coords: pos ? { lat: pos.coords.latitude, lng: pos.coords.longitude } : null };
  } catch {
    return { granted: true, coords: null };
  }
};

/** Courts for the chat, nearest first when location is allowed. */
export const loadNearbyCourts = async ({ sport = null } = {}) => {
  const [{ granted, coords }, data] = await Promise.all([currentPosition(), fetchLiveVenues()]);
  const wanted = sport ? String(sport).toLowerCase() : null;

  let courts = (data?.venues || []).map(presentLiveVenue);
  if (wanted) {
    const matching = courts.filter((v) => (v.sports || []).some((s) => String(s).toLowerCase().includes(wanted)));
    if (matching.length) courts = matching;
  }

  courts = courts.map((v) => {
    const lat = Number(v.lat);
    const lng = Number(v.lng);
    const km = coords && Number.isFinite(lat) && Number.isFinite(lng) ? distanceKm(coords, { lat, lng }) : null;
    return { ...v, distanceKm: km };
  });
  if (coords) courts.sort((a, b) => (a.distanceKm ?? Infinity) - (b.distanceKm ?? Infinity));

  return { courts: courts.slice(0, MAX_COURTS), located: Boolean(coords), granted };
};
