import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { useState } from "react";
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { fonts } from "@/constants/typography";
import { categoryStyle, dateParts, distanceLabel } from "@/lib/flashAIEvents";

const INK = "#111111";
const MUTED = "#6B6B6B";
const LINE = "#E7E7E2";
const GREEN = "#00A35C";
const RED = "#DC2626";

function InfoRow({ icon, title, subtitle, onPress, actionIcon }) {
  const Wrap = onPress ? TouchableOpacity : View;
  return (
    <Wrap style={styles.infoRow} {...(onPress ? { onPress, activeOpacity: 0.75, accessibilityRole: "button" } : {})}>
      <View style={styles.infoIcon}>
        <Ionicons name={icon} size={15} color={INK} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.infoTitle} numberOfLines={2}>{title}</Text>
        {subtitle ? <Text style={styles.infoSub} numberOfLines={2}>{subtitle}</Text> : null}
      </View>
      {actionIcon ? <Ionicons name={actionIcon} size={15} color={MUTED} /> : null}
    </Wrap>
  );
}

function StatusBanner({ event }) {
  if (event.attendState === "joining") {
    return (
      <View style={[styles.status, { backgroundColor: "#F2F2EE" }]}>
        <ActivityIndicator size="small" color={INK} />
        <Text style={styles.statusText}>Saving your spot…</Text>
      </View>
    );
  }
  if (event.attendState === "joined") {
    return (
      <View style={[styles.status, { backgroundColor: "#E9F8F0" }]}>
        <Text style={styles.statusEmoji}>🎉</Text>
        <Text style={[styles.statusText, { color: GREEN }]}>{event.attendAlready ? "You were already on the list" : "You're going! See you there."}</Text>
      </View>
    );
  }
  if (event.attendState === "error") {
    return (
      <View style={[styles.status, { backgroundColor: "#FDECEC" }]}>
        <Ionicons name="alert-circle" size={15} color={RED} />
        <Text style={[styles.statusText, { color: RED }]}>{event.attendMessage || "Couldn't RSVP right now."}</Text>
      </View>
    );
  }
  return null;
}

/** One event in full: what, when, where, who, plus Attend / Calendar / Open. */
export default function FlashAIEventDetailCard({ event, onAttend, onAddToCalendar, onOpen, onOpenMap }) {
  const [expanded, setExpanded] = useState(false);
  if (!event) return null;
  const cat = categoryStyle(event.category);
  const parts = dateParts(event);
  const away = distanceLabel(event.distanceKm);
  const going = Number(event.going) || 0;
  const pct = event.maxParticipants ? Math.min(1, going / event.maxParticipants) : null;
  const joined = event.joined || event.attendState === "joined";
  const blocked = event.status === "cancelled" ? "Cancelled" : event.ended ? "Ended" : event.full || event.spotsLeft === 0 ? "Full" : null;
  const description = String(event.description || "").trim();
  const long = description.length > 160;

  return (
    <View style={styles.card}>
      <View style={[styles.banner, { backgroundColor: cat.tint }]}>
        {event.bannerUrl ? (
          <Image source={{ uri: event.bannerUrl }} style={StyleSheet.absoluteFill} contentFit="cover" transition={200} />
        ) : (
          <Text style={styles.bannerEmoji}>{cat.emoji}</Text>
        )}
        <LinearGradient colors={["rgba(0,0,0,0)", "rgba(0,0,0,0.55)"]} style={StyleSheet.absoluteFill} />
        <View style={styles.bannerTop}>
          <View style={[styles.chip, { backgroundColor: "rgba(255,255,255,0.92)" }]}>
            <Text style={styles.chipEmoji}>{cat.emoji}</Text>
            <Text style={[styles.chipText, { color: cat.ink }]}>{cat.label}</Text>
          </View>
          {blocked ? (
            <View style={[styles.chip, { backgroundColor: blocked === "Full" ? "#FFF7ED" : "#FDECEC" }]}>
              <Text style={[styles.chipText, { color: blocked === "Full" ? "#C2410C" : RED }]}>{blocked}</Text>
            </View>
          ) : null}
        </View>
        <View style={styles.bannerBottom}>
          {parts?.relative ? <Text style={styles.relative}>{parts.relative.toUpperCase()}</Text> : null}
          <Text style={styles.title} numberOfLines={2}>{event.title}</Text>
        </View>
      </View>

      <StatusBanner event={event} />

      <View style={styles.body}>
        {parts ? <InfoRow icon="calendar-outline" title={parts.full} subtitle={parts.time ? `Starts ${parts.time}` : null} /> : null}
        {event.location ? (
          <InfoRow
            icon="location-outline"
            title={event.location}
            subtitle={away ? `${away} from you` : "Tap for directions"}
            onPress={() => onOpenMap?.(event.location)}
            actionIcon="map-outline"
          />
        ) : null}
        <InfoRow
          icon="people-outline"
          title={event.maxParticipants ? `${going} of ${event.maxParticipants} going` : `${going} going`}
          subtitle={event.host ? `Hosted by ${event.host}${event.isHost ? " (you)" : ""}` : null}
        />
        {pct != null ? (
          <View style={styles.progress}>
            <View style={[styles.progressFill, { width: `${Math.max(4, pct * 100)}%`, backgroundColor: pct >= 0.9 ? "#F97316" : INK }]} />
          </View>
        ) : null}

        {description ? (
          <TouchableOpacity activeOpacity={long ? 0.7 : 1} onPress={() => long && setExpanded((v) => !v)} style={styles.section}>
            <Text style={styles.sectionLabel}>ABOUT</Text>
            <Text style={styles.description} numberOfLines={expanded ? undefined : 4}>{description}</Text>
            {long ? <Text style={styles.more}>{expanded ? "Show less" : "Read more"}</Text> : null}
          </TouchableOpacity>
        ) : null}

        {event.announcement?.title || event.announcement?.body ? (
          <View style={styles.announcement}>
            <Ionicons name="megaphone-outline" size={14} color="#B45309" />
            <View style={{ flex: 1 }}>
              {event.announcement.title ? <Text style={styles.annTitle}>{event.announcement.title}</Text> : null}
              {event.announcement.body ? <Text style={styles.annBody} numberOfLines={3}>{event.announcement.body}</Text> : null}
            </View>
          </View>
        ) : null}

        {event.openSlots?.length ? (
          <View style={styles.section}>
            <Text style={styles.sectionLabel}>HELP NEEDED</Text>
            <View style={styles.slots}>
              {event.openSlots.map((s) => (
                <View key={s} style={styles.slot}>
                  <Ionicons name="hand-left-outline" size={11} color={INK} />
                  <Text style={styles.slotText}>{s}</Text>
                </View>
              ))}
            </View>
          </View>
        ) : null}

        {event.comments || event.photos || event.polls ? (
          <View style={styles.stats}>
            {event.comments ? <Text style={styles.stat}>💬 {event.comments}</Text> : null}
            {event.photos ? <Text style={styles.stat}>📸 {event.photos}</Text> : null}
            {event.polls ? <Text style={styles.stat}>📊 {event.polls} poll{event.polls === 1 ? "" : "s"}</Text> : null}
          </View>
        ) : null}
      </View>

      <View style={styles.actions}>
        {event.isHost ? (
          <View style={[styles.btn, styles.btnQuiet]}>
            <Ionicons name="star" size={14} color={INK} />
            <Text style={styles.btnQuietText}>You're hosting</Text>
          </View>
        ) : joined ? (
          <View style={[styles.btn, styles.btnGoing]}>
            <Ionicons name="checkmark-circle" size={15} color={GREEN} />
            <Text style={styles.btnGoingText}>Going</Text>
          </View>
        ) : blocked ? (
          <View style={[styles.btn, styles.btnQuiet]}>
            <Text style={styles.btnQuietText}>{blocked}</Text>
          </View>
        ) : (
          <TouchableOpacity
            style={[styles.btn, styles.btnPrimary]}
            onPress={() => onAttend?.(event)}
            disabled={event.attendState === "joining"}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel={`Attend ${event.title}`}
          >
            {event.attendState === "joining" ? <ActivityIndicator size="small" color="#FFF" /> : <Text style={styles.btnPrimaryText}>Attend</Text>}
          </TouchableOpacity>
        )}
        {event.startsAt ? (
          <TouchableOpacity style={styles.iconBtn} onPress={() => onAddToCalendar?.(event)} accessibilityRole="button" accessibilityLabel="Add to Google Calendar">
            <Ionicons name="calendar-number-outline" size={18} color={INK} />
          </TouchableOpacity>
        ) : null}
        <TouchableOpacity style={styles.iconBtn} onPress={() => onOpen?.(event)} accessibilityRole="button" accessibilityLabel="Open event page">
          <Ionicons name="open-outline" size={18} color={INK} />
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    marginTop: 10,
    width: "100%",
    borderRadius: 20,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: LINE,
    overflow: "hidden",
    shadowColor: "#000",
    shadowOpacity: 0.06,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
  },
  banner: { height: 150, justifyContent: "space-between", overflow: "hidden" },
  bannerEmoji: { position: "absolute", alignSelf: "center", top: 32, fontSize: 60 },
  bannerTop: { flexDirection: "row", justifyContent: "space-between", padding: 10 },
  bannerBottom: { padding: 12, gap: 2 },
  relative: { color: "#FFF", fontSize: 10, fontFamily: fonts.bold, letterSpacing: 1, opacity: 0.9 },
  title: { color: "#FFF", fontSize: 19, lineHeight: 23, fontFamily: fonts.bold },
  chip: { flexDirection: "row", alignItems: "center", gap: 4, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3 },
  chipEmoji: { fontSize: 11 },
  chipText: { fontSize: 11, fontFamily: fonts.semiBold },
  status: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 14, paddingVertical: 10 },
  statusEmoji: { fontSize: 15 },
  statusText: { flex: 1, color: INK, fontSize: 13, fontFamily: fonts.semiBold },
  body: { paddingHorizontal: 14, paddingTop: 8, paddingBottom: 4 },
  infoRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 7 },
  infoIcon: { width: 32, height: 32, borderRadius: 10, backgroundColor: "#F4F4F1", alignItems: "center", justifyContent: "center" },
  infoTitle: { color: INK, fontSize: 13, fontFamily: fonts.semiBold },
  infoSub: { color: MUTED, fontSize: 12, fontFamily: fonts.regular, marginTop: 1 },
  progress: { height: 5, borderRadius: 3, backgroundColor: "#EEEEEA", marginLeft: 42, marginTop: -2, marginBottom: 6, overflow: "hidden" },
  progressFill: { height: "100%", borderRadius: 3 },
  section: { marginTop: 8 },
  sectionLabel: { color: MUTED, fontSize: 10, fontFamily: fonts.bold, letterSpacing: 0.8, marginBottom: 4 },
  description: { color: "#2B2B2B", fontSize: 13, lineHeight: 19, fontFamily: fonts.regular },
  more: { color: INK, fontSize: 12, fontFamily: fonts.semiBold, marginTop: 3 },
  announcement: { flexDirection: "row", gap: 8, marginTop: 10, padding: 10, borderRadius: 12, backgroundColor: "#FFF8EB" },
  annTitle: { color: "#78350F", fontSize: 12, fontFamily: fonts.bold },
  annBody: { color: "#92400E", fontSize: 12, fontFamily: fonts.regular, marginTop: 1 },
  slots: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  slot: { flexDirection: "row", alignItems: "center", gap: 4, borderRadius: 999, borderWidth: 1, borderColor: LINE, paddingHorizontal: 8, paddingVertical: 3 },
  slotText: { color: INK, fontSize: 11, fontFamily: fonts.medium },
  stats: { flexDirection: "row", gap: 14, marginTop: 10 },
  stat: { color: MUTED, fontSize: 12, fontFamily: fonts.medium },
  actions: { flexDirection: "row", gap: 8, padding: 12, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: LINE, marginTop: 8 },
  btn: { flex: 1, height: 42, borderRadius: 12, alignItems: "center", justifyContent: "center", flexDirection: "row", gap: 6 },
  btnPrimary: { backgroundColor: INK },
  btnPrimaryText: { color: "#FFF", fontSize: 14, fontFamily: fonts.bold },
  btnGoing: { backgroundColor: "#E9F8F0" },
  btnGoingText: { color: GREEN, fontSize: 14, fontFamily: fonts.bold },
  btnQuiet: { backgroundColor: "#F2F2EE" },
  btnQuietText: { color: MUTED, fontSize: 13, fontFamily: fonts.semiBold },
  iconBtn: { width: 42, height: 42, borderRadius: 12, backgroundColor: "#F2F2EE", alignItems: "center", justifyContent: "center" },
});
