import { Image } from "expo-image";
import { Ionicons } from "@expo/vector-icons";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { fonts } from "@/constants/typography";

const INK = "#111111";
const MUTED = "#6B6B6B";
const LINE = "#E7E7E2";
const GREEN = "#00B665";

const distanceLabel = (km) => {
  if (km == null || !Number.isFinite(km)) return null;
  return km < 1 ? `${Math.round(km * 1000)} m away` : `${km < 10 ? km.toFixed(1) : Math.round(km)} km away`;
};

const hourLabel = (h) => {
  const n = Number(h);
  if (!Number.isFinite(n)) return null;
  const hh = ((n + 11) % 12) + 1;
  return `${hh} ${n < 12 || n === 24 ? "AM" : "PM"}`;
};

const hoursLabel = (open, close) => {
  if (open == null || close == null) return null;
  if (Number(open) === 0 && (Number(close) === 24 || Number(close) === 0)) return "Open 24 hours";
  const a = hourLabel(open);
  const b = hourLabel(close);
  return a && b ? `${a} – ${b}` : null;
};

function Fact({ icon, children }) {
  return (
    <View style={styles.fact}>
      <Ionicons name={icon} size={13} color={INK} />
      <Text style={styles.factText} numberOfLines={1}>{children}</Text>
    </View>
  );
}

/** One court picked in the chat: key facts at a glance and a tap through to slots and booking. */
export default function FlashAICourtDetailCard({ court, onOpen }) {
  if (!court) return null;
  const away = distanceLabel(court.distanceKm);
  const hours = hoursLabel(court.openHour, court.closeHour);
  const rating = court.rating && court.rating !== "New" ? `${court.rating} ★` : "New";
  const amenities = (court.amenities || []).map((a) => (typeof a === "string" ? a : a?.label)).filter(Boolean).slice(0, 4);
  const place = court.address || [court.area, court.city].filter(Boolean).join(", ");

  return (
    <TouchableOpacity
      activeOpacity={0.9}
      onPress={() => onOpen?.(court)}
      style={styles.card}
      accessibilityRole="button"
      accessibilityLabel={`${court.name}. Tap to see slots and book`}
    >
      <Image source={court.photos?.[0] || court.image} style={styles.image} contentFit="cover" transition={150} />
      <View style={styles.badge}>
        <Ionicons name="star" size={10} color="#FFFFFF" />
        <Text style={styles.badgeText}>{rating}</Text>
      </View>

      <View style={styles.body}>
        <Text style={styles.name} numberOfLines={2}>{court.name}</Text>
        {place ? <Text style={styles.address} numberOfLines={2}>{place}</Text> : null}

        <View style={styles.facts}>
          {away ? <Fact icon="navigate">{away}</Fact> : null}
          {court.pricePerHour ? <Fact icon="pricetag">₹{court.pricePerHour}/hr</Fact> : null}
          {hours ? <Fact icon="time">{hours}</Fact> : null}
          {Array.isArray(court.courts) && court.courts.length ? (
            <Fact icon="grid">{court.courts.length} {court.courts.length === 1 ? "court" : "courts"}</Fact>
          ) : null}
        </View>

        {court.sports?.length ? (
          <View style={styles.chips}>
            {court.sports.slice(0, 4).map((s) => (
              <View key={s} style={styles.chip}>
                <Text style={styles.chipText}>{s}</Text>
              </View>
            ))}
          </View>
        ) : null}

        {amenities.length ? (
          <Text style={styles.amenities} numberOfLines={1}>
            {amenities.join(" · ")}
          </Text>
        ) : null}

        <View style={styles.cta}>
          <Ionicons name="calendar" size={15} color="#FFFFFF" />
          <Text style={styles.ctaText}>View slots & book</Text>
          <Ionicons name="chevron-forward" size={15} color="#FFFFFF" />
        </View>
      </View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  card: {
    marginTop: 10,
    borderRadius: 16,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: LINE,
    overflow: "hidden",
    maxWidth: 340,
  },
  image: { width: "100%", height: 150, backgroundColor: "#EEE" },
  badge: {
    position: "absolute",
    top: 10,
    left: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    backgroundColor: "rgba(17,17,17,0.78)",
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  badgeText: { color: "#FFFFFF", fontSize: 11, fontFamily: fonts.semiBold },
  body: { padding: 12, gap: 6 },
  name: { color: INK, fontSize: 16, fontFamily: fonts.bold },
  address: { color: MUTED, fontSize: 12, fontFamily: fonts.regular },
  facts: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 2 },
  fact: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "#F2F2EE",
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  factText: { color: INK, fontSize: 11, fontFamily: fonts.medium },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  chip: { borderWidth: 1, borderColor: LINE, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3 },
  chipText: { color: INK, fontSize: 11, fontFamily: fonts.regular },
  amenities: { color: MUTED, fontSize: 11, fontFamily: fonts.regular },
  cta: {
    marginTop: 4,
    height: 42,
    borderRadius: 12,
    backgroundColor: GREEN,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  ctaText: { color: "#FFFFFF", fontSize: 14, fontFamily: fonts.semiBold },
});
