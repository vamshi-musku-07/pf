import * as Localization from "expo-localization";
import {
  ALL_CITIES as INDIA_ALL_CITIES,
  POPULAR_CITIES as INDIA_POPULAR_CITIES,
} from "./indianCities";
import {
  ALL_CITIES as USA_ALL_CITIES,
  POPULAR_CITIES as USA_POPULAR_CITIES,
} from "./usaCities";

const US_COUNTRY = /^(us|usa|u\.s\.a?\.?|united states(?: of america)?)$/i;
const IN_COUNTRY = /^(in|ind|india|bharat)$/i;

function coordsMarket(latitude, longitude) {
  const lat = Number(latitude);
  const lng = Number(longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;

  if (lat >= 6 && lat <= 37.6 && lng >= 68 && lng <= 97.5) return "in";
  if (lat >= 24.4 && lat <= 49.5 && lng >= -125 && lng <= -66.8) return "us";
  if (lat >= 51 && lat <= 72 && lng >= -170 && lng <= -129) return "us";
  if (lat >= 18.5 && lat <= 22.5 && lng >= -161 && lng <= -154.5) return "us";
  return null;
}

function listedCityMarket(cityName) {
  const want = String(cityName || "")
    .trim()
    .toLowerCase();
  if (!want) return null;

  const inUsa =
    USA_ALL_CITIES.some((name) => name.toLowerCase() === want) ||
    USA_POPULAR_CITIES.some((city) => city.name.toLowerCase() === want);
  const inIndia =
    INDIA_ALL_CITIES.some((name) => name.toLowerCase() === want) ||
    INDIA_POPULAR_CITIES.some((city) => city.name.toLowerCase() === want);

  if (inUsa && !inIndia) return "us";
  if (inIndia && !inUsa) return "in";
  return null;
}

function timezoneMarket() {
  let timeZone = "";
  try {
    timeZone =
      Localization.getCalendars?.()?.[0]?.timeZone ||
      Intl.DateTimeFormat().resolvedOptions().timeZone ||
      "";
  } catch {
    timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || "";
  }

  if (
    timeZone.startsWith("America/") ||
    timeZone.startsWith("US/") ||
    timeZone === "Pacific/Honolulu" ||
    timeZone === "Pacific/Guam"
  ) {
    return "us";
  }
  if (timeZone === "Asia/Kolkata" || timeZone === "Asia/Calcutta") return "in";
  return null;
}

function localeMarket() {
  try {
    const region = String(Localization.getLocales?.()?.[0]?.regionCode || "").toUpperCase();
    if (region === "US") return "us";
    if (region === "IN") return "in";
  } catch {
    // ignore
  }
  return null;
}

/** USA vs India city lists follow where the user actually is. */
export function resolveCityMarket(place) {
  const fromCoords = coordsMarket(place?.latitude, place?.longitude);
  if (fromCoords) return fromCoords;

  const country = String(place?.country || "").trim();
  const iso = String(place?.isoCountryCode || place?.countryCode || "").trim();
  if (US_COUNTRY.test(country) || US_COUNTRY.test(iso)) return "us";
  if (IN_COUNTRY.test(country) || IN_COUNTRY.test(iso)) return "in";

  const fromTimezone = timezoneMarket();
  if (fromTimezone) return fromTimezone;

  const fromCity = listedCityMarket(place?.city || place?.primary);
  if (fromCity) return fromCity;

  return localeMarket() || "in";
}

export function cityCatalogForMarket(market) {
  if (market === "us") {
    return {
      market: "us",
      country: "United States",
      popular: USA_POPULAR_CITIES,
      all: USA_ALL_CITIES,
    };
  }
  return {
    market: "in",
    country: "India",
    popular: INDIA_POPULAR_CITIES,
    all: INDIA_ALL_CITIES,
  };
}

export function cityCatalogForPlace(place) {
  return cityCatalogForMarket(resolveCityMarket(place));
}
