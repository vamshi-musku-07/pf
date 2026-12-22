import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { Image as ExpoImage } from "expo-image";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { fetchLiveVenues, getCourtsCatalogBaseUrl } from "@/components/courts/courtsApi";
import { presentLiveVenue } from "@/components/courts/playVenue";
import { PlaceProvider, usePlace } from "@/components/courts/PlaceContext";
import { LocationPickerHost, useLocationPicker } from "@/components/courts/useLocationPicker";
import { venueKm, venuesForPlace } from "@/components/courts/venueFilters";
import { BACK_TO_HOME } from "@/lib/navigationBack";
import { fonts } from "@/constants/typography";

const FALLBACK_IMAGE = require("../assets/play/venue-rooftop-court.png");
const SHOW_COUNT = 5;
/** Home popular pool — wide enough to show real “X km away” values */
const HOME_NEARBY_KM = 25;

function shufflePick(list, count) {
  const copy = [...(list || [])];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy.slice(0, count);
}

function formatPrice(venue) {
  const raw =
    venue?.pricePerHour ??
    venue?.price_per_hour ??
    venue?.startingPrice ??
    venue?.minPrice ??
    venue?.price;
  const num = Number(raw);
  if (!Number.isFinite(num) || num <= 0) return "View rates";
  if (Number.isInteger(num)) return `₹${num}/hr`;
  return `₹${num.toFixed(2)}/hr`;
}

function formatDistanceAway(km) {
  if (km == null || !Number.isFinite(km)) return null;
  if (km < 1) {
    const tenths = Math.max(0.1, Math.round(km * 10) / 10);
    return `${tenths} km away`;
  }
  return `${Math.round(km)} km away`;
}

/**
 * presentLiveVenue overwrites `area` with city — rebuild a specific place
 * from the full address / locality fields instead of always showing the city.
 */
function placeLabel(venue) {
  const city = String(venue?.city || "").trim();
  const state = String(venue?.state || "").trim();
  const addressParts = String(venue?.address || "")
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);

  const skip = new Set(
    [city, state, String(venue?.pincode || "").trim(), "India"]
      .filter(Boolean)
      .map((v) => v.toLowerCase()),
  );

  const specific = addressParts.filter((part) => !skip.has(part.toLowerCase()));

  // Prefer locality / street from address (first meaningful bits)
  if (specific.length >= 2) {
    return `${specific[0]}, ${specific[1]}`;
  }
  if (specific.length === 1) {
    return city && specific[0].toLowerCase() !== city.toLowerCase()
      ? `${specific[0]}, ${city}`
      : specific[0];
  }

  // Raw fields before overwrite aren't available — try common API aliases
  const locality =
    venue?.locality ||
    venue?.neighborhood ||
    venue?.suburb ||
    venue?.landmark ||
    "";
  if (locality && city) return `${locality}, ${city}`;
  if (locality) return String(locality);
  if (city) return city;
  return "Nearby";
}

function CourtCard({ venue, onBook, colors }) {
  const imageSource = venue?.image || venue?.photos?.[0] || FALLBACK_IMAGE;
  const place = venue.placeLabel || placeLabel(venue);
  const away = formatDistanceAway(venue.distanceKm);

  return (
    <TouchableOpacity
      activeOpacity={0.92}
      onPress={onBook}
      accessibilityRole="button"
      accessibilityLabel={`Open ${venue.name || "court"} details`}
      style={[styles.card, { backgroundColor: colors.cardBg, borderColor: colors.cardBorder }]}
    >
      <ExpoImage
        source={imageSource}
        style={styles.thumb}
        contentFit="cover"
        cachePolicy="memory-disk"
        recyclingKey={`home-court-${venue.id}`}
        transition={0}
      />
      <View style={styles.body}>
        <View style={styles.titleRow}>
          <Text style={[styles.name, { color: colors.text }]} numberOfLines={1}>
            {venue.name || "Sports Court"}
          </Text>
          {away ? (
            <Text style={[styles.away, { color: colors.muted }]} numberOfLines={1}>
              {away}
            </Text>
          ) : null}
        </View>
        <View style={styles.locationRow}>
          <Ionicons name="location-sharp" size={13} color={colors.muted} />
          <Text style={[styles.location, { color: colors.muted }]} numberOfLines={1}>
            {place}
          </Text>
        </View>
        <View style={styles.priceRow}>
          <Text style={[styles.price, { color: colors.text }]}>{formatPrice(venue)}</Text>
          <TouchableOpacity
            onPress={onBook}
            activeOpacity={0.88}
            style={[styles.bookBtn, { backgroundColor: colors.bookBg }]}
            accessibilityRole="button"
            accessibilityLabel={`Book ${venue.name || "court"}`}
          >
            <Text style={[styles.bookText, { color: colors.bookText }]}>Book</Text>
          </TouchableOpacity>
        </View>
      </View>
    </TouchableOpacity>
  );
}

function CourtSkeleton({ colors }) {
  return (
    <View style={[styles.card, { backgroundColor: colors.cardBg, borderColor: colors.cardBorder }]}>
      <View style={[styles.thumb, { backgroundColor: colors.skeleton }]} />
      <View style={styles.body}>
        <View style={[styles.skelLine, { width: "70%", backgroundColor: colors.skeleton }]} />
        <View style={[styles.skelLine, { width: "48%", height: 12, backgroundColor: colors.skeleton }]} />
        <View style={styles.priceRow}>
          <View style={[styles.skelLine, { width: "36%", height: 14, backgroundColor: colors.skeleton }]} />
          <View style={[styles.bookBtn, { backgroundColor: colors.skeleton, opacity: 0.7 }]} />
        </View>
      </View>
    </View>
  );
}

/**
 * Home — Popular courts near you (4–5 random nearby venues).
 */
export default function HomePopularCourtsSection(props) {
  return (
    <PlaceProvider>
      <HomePopularCourtsSectionInner {...props} />
    </PlaceProvider>
  );
}

function HomePopularCourtsSectionInner({ isDark = false }) {
  const router = useRouter();
  const { place, ready } = usePlace();
  const locationPicker = useLocationPicker({ autoPrompt: false });
  const [loading, setLoading] = useState(() => Boolean(getCourtsCatalogBaseUrl()));
  const [venues, setVenues] = useState([]);
  const headingLocation = locationPicker.place;

  const colors = useMemo(
    () =>
      isDark
        ? {
            sectionBg: "#2A2A2E",
            title: "#F5F5F7",
            text: "#F5F5F7",
            muted: "#A1A1AA",
            cardBg: "#1C1C1E",
            cardBorder: "#3A3A3E",
            bookBg: "#F5F5F7",
            bookText: "#111111",
            skeleton: "#3A3A3E",
          }
        : {
            sectionBg: "#FFFFFF",
            title: "#111827",
            text: "#111827",
            muted: "#9CA3AF",
            cardBg: "#FFFFFF",
            cardBorder: "#E8E8EC",
            bookBg: "#1A1A1A",
            bookText: "#FFFFFF",
            skeleton: "#E5E7EB",
          },
    [isDark],
  );

  const placeKey = !ready
    ? ""
    : place?.mode === "city"
      ? `city:${String(place.city || place.primary || "").toLowerCase()}`
      : place?.mode === "gps" &&
          Number.isFinite(place.latitude) &&
          Number.isFinite(place.longitude)
        ? `gps:${place.latitude.toFixed(4)},${place.longitude.toFixed(4)}`
        : place?.primary
          ? `place:${String(place.primary).toLowerCase()}`
          : "none";

  useEffect(() => {
    let cancelled = false;
    if (!ready) return undefined;
    if (!getCourtsCatalogBaseUrl()) {
      setLoading(false);
      setVenues([]);
      return undefined;
    }

    (async () => {
      setLoading(true);
      try {
        const data = await fetchLiveVenues();
        if (cancelled) return;

        // Keep raw locality before presentLiveVenue overwrites `area` with city
        const all = (data?.venues || []).map((raw) => {
          const presented = presentLiveVenue(raw);
          const origin =
            place?.mode === "gps" &&
            Number.isFinite(place.latitude) &&
            Number.isFinite(place.longitude)
              ? { latitude: place.latitude, longitude: place.longitude }
              : null;
          return {
            ...presented,
            // Preserve real locality for the card
            locality: raw.area || raw.locality || raw.neighborhood || "",
            city: raw.city || presented.city || "",
            state: raw.state || "",
            pincode: raw.pincode || "",
            placeLabel: placeLabel({
              ...presented,
              area: raw.area,
              city: raw.city,
              state: raw.state,
              pincode: raw.pincode,
              locality: raw.locality || raw.neighborhood,
              address: [
                raw.address,
                raw.area,
                raw.city,
                raw.state,
                raw.pincode,
              ]
                .filter(Boolean)
                .join(", "),
            }),
            distanceKm: venueKm(presented, origin),
          };
        });

        const nearby = venuesForPlace(all, place, HOME_NEARBY_KM);
        const source = nearby.length >= 3 ? nearby : all;
        const ranked = [...source].sort((a, b) => {
          const da = a.distanceKm;
          const db = b.distanceKm;
          if (da == null && db == null) return 0;
          if (da == null) return 1;
          if (db == null) return -1;
          return da - db;
        });
        // Random among the nearest courts so list stays local but not always identical
        const nearestPool = ranked.slice(0, Math.max(SHOW_COUNT * 3, 12));
        setVenues(shufflePick(nearestPool, SHOW_COUNT));
      } catch {
        if (!cancelled) setVenues([]);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [place, placeKey, ready]);

  const openVenue = useCallback(
    (venue) => {
      const id = venue?.id != null ? String(venue.id) : "";
      let venueData = "";
      try {
        venueData = venue ? JSON.stringify(venue) : "";
      } catch {
        venueData = "";
      }
      router.push({
        pathname: "/courts",
        params: {
          backTo: BACK_TO_HOME,
          ...(id ? { venueId: id } : {}),
          ...(venueData ? { venueData } : {}),
        },
      });
    },
    [router],
  );

  const openAllCourts = useCallback(() => {
    router.push({
      pathname: "/courts",
      params: { backTo: BACK_TO_HOME },
    });
  }, [router]);

  if (!loading && venues.length === 0) {
    return <LocationPickerHost picker={locationPicker} />;
  }

  return (
    <>
      <View style={[styles.section, { backgroundColor: colors.sectionBg }]}>
        <View style={styles.sectionInner}>
          <View style={styles.headerRow}>
            <View style={styles.headerText}>
              <Text style={[styles.title, { color: colors.title }]}>Popular courts near you</Text>
              <TouchableOpacity
                onPress={locationPicker.open}
                activeOpacity={0.75}
                hitSlop={8}
                style={styles.headingLocationRow}
                accessibilityRole="button"
                accessibilityLabel={`Change location, ${headingLocation}`}
              >
                <Text
                  style={[styles.headingLocation, { color: colors.muted }]}
                  numberOfLines={1}
                >
                  {headingLocation}
                </Text>
                <Ionicons name="chevron-down" size={12} color={colors.muted} />
              </TouchableOpacity>
            </View>
            <TouchableOpacity onPress={openAllCourts} activeOpacity={0.8} hitSlop={8}>
              <Text style={[styles.seeAll, { color: colors.muted }]}>See all</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.list}>
            {loading
              ? Array.from({ length: 4 }, (_, i) => <CourtSkeleton key={`skel-${i}`} colors={colors} />)
              : venues.map((venue) => (
                  <CourtCard
                    key={String(venue.id)}
                    venue={venue}
                    colors={colors}
                    onBook={() => openVenue(venue)}
                  />
                ))}
          </View>

          {loading ? (
            <View style={styles.loadingHint}>
              <ActivityIndicator size="small" color={colors.muted} />
            </View>
          ) : null}
        </View>
      </View>
      <LocationPickerHost picker={locationPicker} />
    </>
  );
}

const styles = StyleSheet.create({
  section: {
    marginTop: 10,
    marginBottom: 6,
    paddingTop: 16,
    paddingBottom: 16,
    borderRadius: 16, // rounded-xl
    overflow: "hidden",
  },
  sectionInner: {
    paddingHorizontal: 14,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    marginBottom: 14,
    gap: 12,
  },
  headerText: {
    flex: 1,
    minWidth: 0,
  },
  title: {
    fontFamily: fonts.oswaldBold,
    fontSize: 20,
    letterSpacing: 0.2,
  },
  headingLocationRow: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: 2,
    marginTop: 2,
    maxWidth: "100%",
  },
  headingLocation: {
    flexShrink: 1,
    minWidth: 0,
    fontFamily: fonts.regular,
    fontSize: 12,
    lineHeight: 15,
  },
  seeAll: {
    fontFamily: fonts.semiBold,
    fontSize: 13,
    marginTop: 4,
  },
  list: {
    gap: 12,
  },
  card: {
    flexDirection: "row",
    alignItems: "stretch",
    borderRadius: 16,
    borderWidth: 1,
    paddingVertical: 12,
    paddingHorizontal: 12,
    gap: 12,
  },
  thumb: {
    width: 108,
    height: 78,
    borderRadius: 12,
    backgroundColor: "#E5E7EB",
  },
  body: {
    flex: 1,
    minWidth: 0,
    justifyContent: "center",
    gap: 4,
  },
  titleRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 8,
  },
  name: {
    flex: 1,
    minWidth: 0,
    fontFamily: fonts.bold,
    fontSize: 15,
    letterSpacing: -0.2,
  },
  locationRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
  },
  location: {
    flex: 1,
    fontFamily: fonts.regular,
    fontSize: 12,
  },
  away: {
    flexShrink: 0,
    fontFamily: fonts.medium,
    fontSize: 11,
    marginTop: 2,
  },
  priceRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    marginTop: 2,
  },
  price: {
    flex: 1,
    fontFamily: fonts.bold,
    fontSize: 14,
  },
  bookBtn: {
    paddingHorizontal: 18,
    paddingVertical: 8,
    borderRadius: 999,
    alignItems: "center",
    justifyContent: "center",
  },
  bookText: {
    fontFamily: fonts.semiBold,
    fontSize: 13,
  },
  skelLine: {
    height: 14,
    borderRadius: 6,
  },
  loadingHint: {
    marginTop: 8,
    alignItems: "center",
  },
});
