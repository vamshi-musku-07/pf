import { Ionicons } from "@expo/vector-icons";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { fonts } from "@/constants/typography";

const INK = "#111111";
const MUTED = "#6B6B6B";
const LINE = "#E7E7E2";
const BLUE = "#1A73E8";

const whenLabel = (startsAt, endsAt) => {
  const s = new Date(startsAt);
  const e = new Date(endsAt);
  if (Number.isNaN(s.getTime())) return "";
  const day = s.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
  const time = (d) => d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  return Number.isNaN(e.getTime()) ? `${day} · ${time(s)}` : `${day} · ${time(s)} – ${time(e)}`;
};

/** An event Flash is adding to Google Calendar; the button reopens Calendar if the user closed it. */
export default function FlashAICalendarCard({ event, onAdd }) {
  if (!event) return null;
  return (
    <View style={styles.card}>
      <View style={styles.top}>
        <View style={styles.icon}>
          <Ionicons name="calendar" size={18} color={BLUE} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.title} numberOfLines={2}>{event.title}</Text>
          <Text style={styles.meta}>{whenLabel(event.startsAt, event.endsAt)}</Text>
          {event.location ? <Text style={styles.meta} numberOfLines={1}>{event.location}</Text> : null}
        </View>
      </View>
      <TouchableOpacity
        style={styles.cta}
        activeOpacity={0.85}
        onPress={() => onAdd?.(event)}
        accessibilityRole="button"
        accessibilityLabel={`Add ${event.title} to Google Calendar`}
      >
        <Ionicons name="add-circle-outline" size={16} color="#FFFFFF" />
        <Text style={styles.ctaText}>{event.opened ? "Open Google Calendar again" : "Add to Google Calendar"}</Text>
      </TouchableOpacity>
      {event.opened ? <Text style={styles.hint}>Tap Save in Google Calendar to keep it.</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    marginTop: 10,
    width: "100%",
    borderRadius: 16,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: LINE,
    padding: 12,
    gap: 10,
  },
  top: { flexDirection: "row", gap: 10, alignItems: "flex-start" },
  icon: { width: 36, height: 36, borderRadius: 10, backgroundColor: "#E8F0FE", alignItems: "center", justifyContent: "center" },
  title: { color: INK, fontSize: 15, fontFamily: fonts.bold },
  meta: { color: MUTED, fontSize: 12, fontFamily: fonts.regular, marginTop: 2 },
  cta: {
    height: 40,
    borderRadius: 12,
    backgroundColor: BLUE,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  ctaText: { color: "#FFFFFF", fontSize: 14, fontFamily: fonts.semiBold },
  hint: { color: MUTED, fontSize: 11, fontFamily: fonts.regular, textAlign: "center" },
});
