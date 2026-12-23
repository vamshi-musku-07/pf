import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { ActivityIndicator, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { fonts } from "@/constants/typography";
import { categoryStyle, dateParts, distanceLabel, goingLine, whenLine } from "@/lib/flashAIEvents";

const INK = "#111111";
const MUTED = "#6B6B6B";
const LINE = "#E7E7E2";
const GREEN = "#00A35C";

function AttendButton({ event, busy, onAttend }) {
  if (event.isHost) {
    return (
      <View style={[styles.cta, styles.ctaQuiet]}>
        <Ionicons name="star" size={12} color={INK} />
        <Text style={styles.ctaQuietText}>Hosting</Text>
      </View>
    );
  }
  if (event.joined) {
    return (
      <View style={[styles.cta, styles.ctaGoing]}>
        <Ionicons name="checkmark-circle" size={13} color={GREEN} />
        <Text style={styles.ctaGoingText}>Going</Text>
      </View>
    );
  }
  if (event.spotsLeft === 0 || event.status === "cancelled") {
    return (
      <View style={[styles.cta, styles.ctaQuiet]}>
        <Text style={styles.ctaQuietText}>{event.status === "cancelled" ? "Cancelled" : "Full"}</Text>
      </View>
    );
  }
  return (
    <TouchableOpacity
      style={[styles.cta, styles.ctaPrimary]}
      onPress={() => onAttend?.(event)}
      disabled={busy}
      activeOpacity={0.85}
      accessibilityRole="button"
      accessibilityLabel={`Attend ${event.title}`}
    >
      {busy ? <ActivityIndicator size="small" color="#FFF" /> : <Text style={styles.ctaPrimaryText}>Attend</Text>}
    </TouchableOpacity>
  );
}

function EventCard({ event, index, busy, onDetails, onAttend }) {
  const cat = categoryStyle(event.category);
  const parts = dateParts(event);
  const away = distanceLabel(event.distanceKm);
  return (
    <TouchableOpacity
      activeOpacity={0.9}
      onPress={() => onDetails?.(event)}
      style={styles.card}
      accessibilityRole="button"
      accessibilityLabel={`${event.title}. ${whenLine(event) || ""}. ${event.location || ""}. Tap for details`}
    >
      <View style={[styles.banner, { backgroundColor: cat.tint }]}>
        {event.bannerUrl ? (
          <Image source={{ uri: event.bannerUrl }} style={StyleSheet.absoluteFill} contentFit="cover" transition={180} />
        ) : (
          <Text style={styles.bannerEmoji}>{cat.emoji}</Text>
        )}
        <LinearGradient colors={["rgba(0,0,0,0)", "rgba(0,0,0,0.28)"]} style={StyleSheet.absoluteFill} />
        {parts ? (
          <View style={styles.dateBadge}>
            <Text style={styles.dateMonth}>{parts.month}</Text>
            <Text style={styles.dateDay}>{parts.day}</Text>
          </View>
        ) : null}
        <View style={styles.indexBadge}>
          <Text style={styles.indexText}>{index + 1}</Text>
        </View>
        {away ? (
          <View style={styles.distance}>
            <Ionicons name="navigate" size={10} color="#FFF" />
            <Text style={styles.distanceText}>{away}</Text>
          </View>
        ) : null}
      </View>
      <View style={styles.body}>
        <View style={[styles.chip, { backgroundColor: cat.tint }]}>
          <Text style={styles.chipEmoji}>{cat.emoji}</Text>
          <Text style={[styles.chipText, { color: cat.ink }]}>{cat.label}</Text>
          {event.recurring ? <Ionicons name="repeat" size={10} color={cat.ink} /> : null}
        </View>
        <Text style={styles.title} numberOfLines={2}>{event.title}</Text>
        {whenLine(event) ? (
          <View style={styles.metaRow}>
            <Ionicons name="time-outline" size={12} color={MUTED} />
            <Text style={styles.meta} numberOfLines={1}>{whenLine(event)}</Text>
          </View>
        ) : null}
        {event.location ? (
          <View style={styles.metaRow}>
            <Ionicons name="location-outline" size={12} color={MUTED} />
            <Text style={styles.meta} numberOfLines={1}>{event.location}</Text>
          </View>
        ) : null}
        <View style={styles.metaRow}>
          <Ionicons name="people-outline" size={12} color={event.spotsLeft != null && event.spotsLeft <= 5 ? "#C2410C" : MUTED} />
          <Text style={[styles.meta, event.spotsLeft != null && event.spotsLeft <= 5 && styles.metaHot]} numberOfLines={1}>{goingLine(event)}</Text>
        </View>
        <View style={styles.actions}>
          <TouchableOpacity
            style={[styles.cta, styles.ctaGhost]}
            onPress={() => onDetails?.(event)}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel={`Details for ${event.title}`}
          >
            <Text style={styles.ctaGhostText}>Details</Text>
          </TouchableOpacity>
          <AttendButton event={event} busy={busy} onAttend={onAttend} />
        </View>
      </View>
    </TouchableOpacity>
  );
}

/** Events Flash found, as swipeable cards. Tap for details; Attend RSVPs like the Events screen. */
export default function FlashAIEventCards({ list, onDetails, onAttend, onSeeAll }) {
  const events = list?.events || [];
  if (!events.length) return null;
  return (
    <View style={styles.wrap}>
      <View style={styles.header}>
        <Text style={styles.heading} numberOfLines={1}>{list.heading || "Events"}</Text>
        {list.located ? (
          <View style={styles.liveChip}>
            <View style={styles.liveDot} />
            <Text style={styles.liveText}>Near you</Text>
          </View>
        ) : null}
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row} style={styles.scroll} decelerationRate="fast" snapToInterval={222} snapToAlignment="start">
        {events.map((e, i) => (
          <EventCard key={e.id} event={e} index={i} busy={e.attendState === "joining"} onDetails={onDetails} onAttend={onAttend} />
        ))}
        <TouchableOpacity style={styles.more} onPress={onSeeAll} activeOpacity={0.85} accessibilityRole="button" accessibilityLabel="See all events">
          <View style={styles.moreIcon}>
            <Ionicons name="arrow-forward" size={18} color={INK} />
          </View>
          <Text style={styles.moreText}>All events</Text>
        </TouchableOpacity>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginTop: 10 },
  header: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 8 },
  heading: { flexShrink: 1, color: INK, fontSize: 13, fontFamily: fonts.bold, letterSpacing: 0.1 },
  liveChip: { flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, backgroundColor: "#E9F8F0" },
  liveDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: GREEN },
  liveText: { color: GREEN, fontSize: 10, fontFamily: fonts.semiBold },
  scroll: { marginHorizontal: -24, flexGrow: 0 },
  row: { paddingHorizontal: 24, gap: 10, alignItems: "stretch" },
  card: {
    width: 212,
    borderRadius: 18,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: LINE,
    overflow: "hidden",
    shadowColor: "#000",
    shadowOpacity: 0.06,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
  },
  banner: { height: 104, alignItems: "center", justifyContent: "center", overflow: "hidden" },
  bannerEmoji: { fontSize: 44 },
  dateBadge: {
    position: "absolute",
    top: 8,
    left: 8,
    width: 42,
    paddingVertical: 4,
    borderRadius: 10,
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    shadowColor: "#000",
    shadowOpacity: 0.12,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  dateMonth: { color: "#DC2626", fontSize: 9, fontFamily: fonts.bold, letterSpacing: 0.6 },
  dateDay: { color: INK, fontSize: 17, fontFamily: fonts.bold, lineHeight: 20 },
  indexBadge: { position: "absolute", top: 8, right: 8, minWidth: 20, height: 20, borderRadius: 10, backgroundColor: "rgba(17,17,17,0.72)", alignItems: "center", justifyContent: "center", paddingHorizontal: 5 },
  indexText: { color: "#FFF", fontSize: 10, fontFamily: fonts.bold },
  distance: { position: "absolute", bottom: 8, right: 8, flexDirection: "row", alignItems: "center", gap: 3, backgroundColor: "rgba(17,17,17,0.6)", borderRadius: 999, paddingHorizontal: 7, paddingVertical: 3 },
  distanceText: { color: "#FFF", fontSize: 10, fontFamily: fonts.semiBold },
  body: { padding: 11, gap: 4, flex: 1 },
  chip: { alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 4, borderRadius: 999, paddingHorizontal: 7, paddingVertical: 2 },
  chipEmoji: { fontSize: 10 },
  chipText: { fontSize: 10, fontFamily: fonts.semiBold },
  title: { color: INK, fontSize: 14, lineHeight: 18, fontFamily: fonts.bold, marginTop: 2 },
  metaRow: { flexDirection: "row", alignItems: "center", gap: 5 },
  meta: { flexShrink: 1, color: MUTED, fontSize: 11, fontFamily: fonts.regular },
  metaHot: { color: "#C2410C", fontFamily: fonts.semiBold },
  actions: { flexDirection: "row", gap: 6, marginTop: "auto", paddingTop: 8 },
  cta: { flex: 1, height: 32, borderRadius: 10, alignItems: "center", justifyContent: "center", flexDirection: "row", gap: 4 },
  ctaGhost: { backgroundColor: "#F2F2EE" },
  ctaGhostText: { color: INK, fontSize: 12, fontFamily: fonts.semiBold },
  ctaPrimary: { backgroundColor: INK },
  ctaPrimaryText: { color: "#FFF", fontSize: 12, fontFamily: fonts.bold },
  ctaGoing: { backgroundColor: "#E9F8F0" },
  ctaGoingText: { color: GREEN, fontSize: 12, fontFamily: fonts.bold },
  ctaQuiet: { backgroundColor: "#F2F2EE" },
  ctaQuietText: { color: MUTED, fontSize: 12, fontFamily: fonts.semiBold },
  more: { width: 92, borderRadius: 18, borderWidth: 1, borderColor: LINE, borderStyle: "dashed", alignItems: "center", justifyContent: "center", gap: 8 },
  moreIcon: { width: 38, height: 38, borderRadius: 19, backgroundColor: "#F2F2EE", alignItems: "center", justifyContent: "center" },
  moreText: { color: INK, fontSize: 11, fontFamily: fonts.semiBold },
});
