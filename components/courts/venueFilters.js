export const EMPTY_FILTERS = {
  sort: null,
  sports: [],
  courts: [],
  rating: null,
  near: false,
};

export const SORT_OPTIONS = [
  { id: "price-asc", label: "Price : Low to High" },
  { id: "price-desc", label: "Price : High to Low" },
  { id: "rating-desc", label: "Rating: High to Low" },
  { id: "distance-asc", label: "Distance : Near to Far" },
];

export const SPORT_OPTIONS = [
  "Badminton",
  "Basketball",
  "Box Cricket",
  "Cricket",
  "Cricket Nets",
  "Football",
  "Padel",
  "Pickleball",
  "Pool",
  "Snooker",
  "Swimming",
  "Table Tennis",
  "Tennis",
  "Turf Football",
  "Volleyball",
];

export const COURT_OPTIONS = [
  "Indoor",
  "Outdoor",
  "Indoor | Air-conditioned | Acrylic",
  "Indoor | Air-conditioned | Synthetic",
  "Indoor | Air-conditioned | Wooden",
  "Indoor | Acrylic",
  "Indoor | Synthetic",
  "Indoor | Wooden",
  "Outdoor | Acrylic",
  "Outdoor | Artificial turf",
  "Outdoor | Clay",
  "Outdoor | Concrete",
  "Outdoor | Natural grass",
  "Outdoor | Rubber",
  "Outdoor | Synthetic",
];

export const RATING_OPTIONS = [
  { id: 4.5, label: "4.5 and above" },
  { id: 4, label: "4.0 and above" },
  { id: 3.5, label: "3.5 and above" },
];

export const VENUE_CHIPS = [
  { id: "near", label: "Under 5 km", near: true },
  { id: "badminton", label: "Badminton", sport: "Badminton" },
  { id: "box-cricket", label: "Box Cricket", sport: "Box Cricket" },
  { id: "pickleball", label: "Pickleball", sport: "Pickleball" },
  { id: "padel", label: "Padel", sport: "Padel" },
  { id: "football", label: "Football", sport: "Football" },
];

const SPORT_RULES = {
  Football: { match: ["football", "futsal"], exclude: ["box"] },
  Tennis: { match: ["tennis"], exclude: ["table"] },
  "Cricket Nets": { match: ["cricket"], exclude: ["box"] },
  Cricket: { match: ["cricket"], exclude: ["box", "net"] },
  "Box Cricket": { match: ["box cricket"] },
  "Table Tennis": { match: ["table tennis"] },
  Swimming: { match: ["swim"] },
  Pool: { match: ["pool", "billiard"], exclude: ["swim"] },
  "Turf Football": { match: ["turf"] },
};

function amenityNames(venue) {
  return (venue.amenities || []).map((item) => (typeof item === "string" ? item : item?.label || ""));
}

function venueOffers(venue, sport) {
  const rule = SPORT_RULES[sport] || { match: [sport.toLowerCase()] };
  const blocked = rule.exclude || [];
  const needles = rule.match || [sport.toLowerCase()];
  return (venue.sports || []).some((item) => {
    const name = String(item).toLowerCase();
    if (blocked.some((word) => name.includes(word))) return false;
    return needles.some((word) => name.includes(word));
  });
}

function hasAirConditioning(venue) {
  return amenityNames(venue).some((name) => /air[\s-]*condition|\bac\b/i.test(name));
}

function courtMatches(venue, label) {
  const parts = label.split("|").map((part) => part.trim().toLowerCase());
  const cooled = hasAirConditioning(venue);
  return (venue.courts || []).some((court) => {
    const place = String(court.placement || "").toLowerCase();
    const surface = String(court.surface || "").toLowerCase();
    return parts.every((part) => {
      if (part === "indoor") return place === "indoor";
      if (part === "outdoor") return place === "outdoor";
      if (part.startsWith("air-conditioned") || part.startsWith("air conditioned")) return cooled;
      return surface.includes(part);
    });
  });
}

function venueRating(venue) {
  const value = parseFloat(venue.rating);
  return Number.isFinite(value) ? value : null;
}

function venuePrice(venue) {
  const value = Number(venue.pricePerHour);
  return Number.isFinite(value) ? value : null;
}

function kmBetween(aLat, aLng, bLat, bLng) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(bLat - aLat);
  const dLng = toRad(bLng - aLng);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h =
    sinLat * sinLat +
    Math.cos(toRad(aLat)) * Math.cos(toRad(bLat)) * sinLng * sinLng;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function venueKm(venue, origin) {
  if (
    origin &&
    Number.isFinite(origin.latitude) &&
    Number.isFinite(origin.longitude) &&
    Number.isFinite(Number(venue.lat)) &&
    Number.isFinite(Number(venue.lng))
  ) {
    return kmBetween(origin.latitude, origin.longitude, Number(venue.lat), Number(venue.lng));
  }
  const written = String(venue.distance || "").match(/([\d.]+)\s*km/i);
  if (written) return Number(written[1]);
  return null;
}

export function venuesForPlace(venues, place, radiusKm) {
  const rows = venues || [];
  if (place?.mode === "city") {
    const want = String(place.city || "").trim().toLowerCase();
    if (!want) return rows;
    return rows.filter((venue) => {
      const hay = [venue.city, venue.area, venue.address, venue.state]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return hay.includes(want);
    });
  }
  if (
    place?.mode === "gps" &&
    Number.isFinite(place.latitude) &&
    Number.isFinite(place.longitude)
  ) {
    const origin = { latitude: place.latitude, longitude: place.longitude };
    const radius = Number(radiusKm) > 0 ? Number(radiusKm) : 12;
    return rows.filter((venue) => {
      const km = venueKm(venue, origin);
      return km != null && km <= radius;
    });
  }
  return rows;
}

function compareNumber(a, b, direction) {
  if (a == null && b == null) return 0;
  if (a == null) return 1;
  if (b == null) return -1;
  return direction === "asc" ? a - b : b - a;
}

export function filterCount(filters) {
  return (
    (filters.sort ? 1 : 0) +
    filters.sports.length +
    filters.courts.length +
    (filters.rating ? 1 : 0) +
    (filters.near ? 1 : 0)
  );
}

export function chipSelected(filters, chip) {
  if (chip.near) return filters.near;
  return filters.sports.includes(chip.sport);
}

export function toggleChip(filters, chip) {
  if (chip.near) return { ...filters, near: !filters.near };
  const sports = filters.sports.includes(chip.sport)
    ? filters.sports.filter((sport) => sport !== chip.sport)
    : [...filters.sports, chip.sport];
  return { ...filters, sports };
}

export function applyVenueFilters(venues, filters, origin) {
  const rows = venues.filter((venue) => {
    if (filters.near) {
      const km = venueKm(venue, origin);
      if (km == null || km > 5) return false;
    }
    if (filters.sports.length && !filters.sports.some((sport) => venueOffers(venue, sport))) return false;
    if (filters.courts.length && !filters.courts.some((label) => courtMatches(venue, label))) return false;
    if (filters.rating) {
      const rating = venueRating(venue);
      if (rating == null || rating < filters.rating) return false;
    }
    return true;
  });

  if (!filters.sort) return rows;
  const next = [...rows];
  next.sort((a, b) => {
    if (filters.sort === "price-asc") return compareNumber(venuePrice(a), venuePrice(b), "asc");
    if (filters.sort === "price-desc") return compareNumber(venuePrice(a), venuePrice(b), "desc");
    if (filters.sort === "rating-desc") return compareNumber(venueRating(a), venueRating(b), "desc");
    return compareNumber(venueKm(a, origin), venueKm(b, origin), "asc");
  });
  return next;
}
