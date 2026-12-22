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

const numOrNull = (v) => {
  const n = Number(v);
  return v != null && v !== "" && Number.isFinite(n) ? n : null;
};
const hourOrNull = (v) => {
  const n = numOrNull(v);
  return n != null && n >= 0 && n <= 24 ? Math.round(n) : null;
};
const textOrEmpty = (v, max) => String(v ?? "").trim().slice(0, max);

/** Public venue facts the assistant may read out (no booking or personal data). */
export const summarizeCourtsForAI = (courts = []) =>
  courts.slice(0, MAX_COURTS).map((c) => ({
    id: textOrEmpty(c.id, 64),
    name: textOrEmpty(c.name, 100) || "Court",
    address: textOrEmpty(c.address, 200),
    area: textOrEmpty(c.area, 80),
    city: textOrEmpty(c.city, 80),
    distanceKm: c.distanceKm != null && Number.isFinite(c.distanceKm) ? Math.round(c.distanceKm * 100) / 100 : null,
    pricePerHour: numOrNull(c.pricePerHour),
    rating: typeof c.rating === "number" ? Math.min(5, Math.max(0, c.rating)) : textOrEmpty(c.rating, 10) || null,
    sports: (c.sports || []).map((s) => textOrEmpty(s, 30)).filter(Boolean).slice(0, 8),
    amenities: (c.amenities || []).map((a) => textOrEmpty(typeof a === "string" ? a : a?.label, 40)).filter(Boolean).slice(0, 10),
    openHour: hourOrNull(c.openHour),
    closeHour: hourOrNull(c.closeHour),
    courtCount: Array.isArray(c.courts) ? Math.min(200, c.courts.length) : null,
  })).filter((c) => c.id);

const ORDINALS = { first: 0, "1st": 0, second: 1, "2nd": 1, two: 1, third: 2, "3rd": 2, three: 2, fourth: 3, "4th": 3, four: 3, fifth: 4, "5th": 4, five: 4, sixth: 5, "6th": 5, six: 5, seventh: 6, "7th": 6, seven: 6, eighth: 7, "8th": 7, eight: 7 };
const FILLER = new Set(["i", "ill", "want", "choose", "chose", "pick", "select", "take", "go", "with", "lets", "let", "s", "the", "this", "that", "one", "please", "to", "book", "tell", "me", "about", "show", "details", "of", "for", "court", "venue"]);
const fold = (s) => String(s || "").toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();

/** Same rules as the server's show_court_details, used when a voice tool call arrives with the raw words. */
export const matchShownCourt = (query, courts = []) => {
  if (!courts.length) return null;
  const raw = fold(query);
  if (courts.length === 1 && (!raw || /\b(this|that|it)\b/.test(raw))) return courts[0];
  const q = raw.split(" ").filter((w) => w && !FILLER.has(w)).join(" ");
  if (q.length >= 3) {
    const byName = courts.filter((c) => fold(c.name).includes(q) || q.includes(fold(c.name)));
    if (byName.length === 1) return byName[0];
    const tokens = q.split(" ");
    const scored = courts
      .map((c) => {
        const nameTokens = fold(c.name).split(" ");
        return { c, s: tokens.filter((t) => nameTokens.some((n) => n.startsWith(t) || t.startsWith(n))).length / tokens.length };
      })
      .sort((a, b) => b.s - a.s);
    if (scored[0].s >= 0.99 && (scored.length === 1 || scored[1].s < scored[0].s)) return scored[0].c;
  }
  if (/\blast\b/.test(raw)) return courts[courts.length - 1];
  for (const [word, idx] of Object.entries(ORDINALS)) {
    if (new RegExp(`\\b${word}\\b`).test(raw) && idx < courts.length) return courts[idx];
  }
  const num = raw.match(/\b(\d{1,2})\b/);
  if (num && Number(num[1]) >= 1 && Number(num[1]) <= courts.length && !courts.some((c) => fold(c.name).split(" ").includes(num[1]))) {
    return courts[Number(num[1]) - 1];
  }
  const area = q.replace(/^(in|at|near)\s+/, "");
  if (area.length >= 3) {
    const inArea = courts.filter((c) => [c.area, c.city, c.address].some((v) => v && fold(v).includes(area)));
    if (inArea.length === 1) return inArea[0];
  }
  return null;
};
