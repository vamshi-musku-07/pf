import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { fonts } from "@/constants/typography";
import { categoryStyle, dateParts } from "@/lib/flashAIEvents";

const INK = "#111111";
const MUTED = "#6B6B6B";
const LINE = "#E7E7E2";

/** A link to the Create Event form, prefilled with what the user told Flash. Nothing is created here. */
export default function FlashAIEventCreateCard({ prefill = {}, onOpen }) {
  const cat = prefill.category ? categoryStyle(prefill.category) : null;
  const parts = prefill.date ? dateParts({ date: prefill.date, time: prefill.time }) : null;
  const rows = [
    parts ? { icon: "calendar-outline", text: `${parts.full}${parts.time ? ` · ${parts.time}` : ""}` } : null,
    prefill.location ? { icon: "location-outline", text: prefill.location } : null,
    prefill.maxParticipants ? { icon: "people-outline", text: `Up to ${prefill.maxParticipants} people` } : null,
    prefill.description ? { icon: "document-text-outline", text: prefill.description } : null,
  ].filter(Boolean);

  return (
    <View style={styles.card}>
      <LinearGradient colors={["#111111", "#2A2A2A"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.hero}>
        <View style={styles.heroIcon}>
          <Text style={styles.heroEmoji}>{cat?.emoji || "✨"}</Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.kicker}>NEW EVENT</Text>
          <Text style={styles.heroTitle} numberOfLines={2}>{prefill.title || "Host your own event"}</Text>
        </View>
      </LinearGradient>
      {rows.length || cat ? (
        <View style={styles.body}>
          {cat ? (
            <View style={[styles.chip, { backgroundColor: cat.tint }]}>
              <Text style={styles.chipEmoji}>{cat.emoji}</Text>
              <Text style={[styles.chipText, { color: cat.ink }]}>{cat.label}</Text>
            </View>
          ) : null}
          {rows.map((r) => (
            <View key={r.icon} style={styles.row}>
              <Ionicons name={r.icon} size={14} color={MUTED} />
              <Text style={styles.rowText} numberOfLines={2}>{r.text}</Text>
            </View>
          ))}
        </View>
      ) : (
        <Text style={styles.hint}>Add a title, date, place and a cover photo. It takes a minute.</Text>
      )}
      <TouchableOpacity style={styles.cta} onPress={() => onOpen?.(prefill)} activeOpacity={0.85} accessibilityRole="button" accessibilityLabel="Open the create event form">
        <Ionicons name="add-circle" size={18} color="#FFF" />
        <Text style={styles.ctaText}>{rows.length || prefill.title ? "Review & create" : "Create event"}</Text>
      </TouchableOpacity>
      <Text style={styles.foot}>Nothing is published until you tap Create in the form.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { marginTop: 10, width: "100%", borderRadius: 20, backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: LINE, overflow: "hidden" },
  hero: { flexDirection: "row", alignItems: "center", gap: 12, padding: 14 },
  heroIcon: { width: 46, height: 46, borderRadius: 14, backgroundColor: "rgba(255,255,255,0.12)", alignItems: "center", justifyContent: "center" },
  heroEmoji: { fontSize: 24 },
  kicker: { color: "rgba(255,255,255,0.6)", fontSize: 10, fontFamily: fonts.bold, letterSpacing: 1.2 },
  heroTitle: { color: "#FFF", fontSize: 16, lineHeight: 20, fontFamily: fonts.bold, marginTop: 2 },
  body: { paddingHorizontal: 14, paddingTop: 12, gap: 8 },
  chip: { alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 4, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3 },
  chipEmoji: { fontSize: 11 },
  chipText: { fontSize: 11, fontFamily: fonts.semiBold },
  row: { flexDirection: "row", alignItems: "flex-start", gap: 8 },
  rowText: { flex: 1, color: INK, fontSize: 13, fontFamily: fonts.medium },
  hint: { color: MUTED, fontSize: 13, fontFamily: fonts.regular, paddingHorizontal: 14, paddingTop: 12 },
  cta: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, height: 44, borderRadius: 12, backgroundColor: INK, marginHorizontal: 14, marginTop: 14 },
  ctaText: { color: "#FFF", fontSize: 14, fontFamily: fonts.bold },
  foot: { color: "#A1A19C", fontSize: 11, fontFamily: fonts.regular, textAlign: "center", paddingVertical: 10 },
});
