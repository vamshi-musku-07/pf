import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { fonts } from "@/constants/typography";
import { timeAgo } from "@/lib/flashAIEvents";

const INK = "#111111";
const MUTED = "#6B6B6B";
const LINE = "#E7E7E2";
const GREEN = "#00A35C";

const TYPE_ICON = {
  participant_joined: { icon: "person-add", color: "#15803D", bg: "#E7F8EE" },
  comment: { icon: "chatbubble-ellipses", color: "#1D4ED8", bg: "#E6F0FF" },
  comment_reply: { icon: "return-down-forward", color: "#1D4ED8", bg: "#E6F0FF" },
  comment_like: { icon: "heart", color: "#DB2777", bg: "#FFE9F2" },
  event_like: { icon: "heart", color: "#DB2777", bg: "#FFE9F2" },
  photo: { icon: "image", color: "#7E22CE", bg: "#F3E8FF" },
  announcement: { icon: "megaphone", color: "#B45309", bg: "#FFF1E6" },
  recap: { icon: "sparkles", color: "#B45309", bg: "#FFF1E6" },
  update: { icon: "create", color: "#334155", bg: "#EDF2F7" },
  status_cancelled: { icon: "close-circle", color: "#DC2626", bg: "#FDECEC" },
  event_cancelled: { icon: "close-circle", color: "#DC2626", bg: "#FDECEC" },
  status_active: { icon: "checkmark-circle", color: "#15803D", bg: "#E7F8EE" },
};

function Row({ item, onOpen }) {
  const look = TYPE_ICON[item.type] || { icon: "notifications", color: INK, bg: "#F2F2EE" };
  const unread = !item.read;
  return (
    <TouchableOpacity
      style={[styles.row, unread && styles.rowUnread]}
      activeOpacity={0.8}
      onPress={() => onOpen?.(item)}
      disabled={!item.eventId}
      accessibilityRole="button"
      accessibilityLabel={`${unread ? "Unread. " : ""}${item.title}. ${item.body || ""}`}
    >
      <View style={styles.thumbWrap}>
        {item.eventImage ? (
          <Image source={{ uri: item.eventImage }} style={styles.thumb} contentFit="cover" />
        ) : (
          <View style={[styles.thumb, { backgroundColor: look.bg, alignItems: "center", justifyContent: "center" }]}>
            <Ionicons name={look.icon} size={17} color={look.color} />
          </View>
        )}
        {item.eventImage ? (
          <View style={[styles.badge, { backgroundColor: look.color }]}>
            <Ionicons name={look.icon} size={9} color="#FFF" />
          </View>
        ) : null}
      </View>
      <View style={{ flex: 1 }}>
        <Text style={[styles.title, unread && styles.titleUnread]} numberOfLines={2}>{item.title}</Text>
        {item.body ? <Text style={styles.body} numberOfLines={2}>{item.body}</Text> : null}
        <Text style={styles.meta} numberOfLines={1}>
          {[item.eventTitle, timeAgo(item.createdAt)].filter(Boolean).join(" · ")}
        </Text>
      </View>
      {unread ? <View style={styles.dot} /> : item.eventId ? <Ionicons name="chevron-forward" size={14} color="#B4B4AF" /> : null}
    </TouchableOpacity>
  );
}

/** Event notifications Flash read out. Tap to open the event; mark all read in one tap. */
export default function FlashAIEventNotificationList({ list, onOpen, onMarkAllRead, onSeeAll }) {
  const items = list?.items || [];
  const unreadShown = items.filter((n) => !n.read);
  if (!items.length) {
    return (
      <View style={[styles.card, styles.empty]}>
        <Ionicons name="checkmark-circle" size={18} color={GREEN} />
        <Text style={styles.emptyText}>No event updates. You're all caught up.</Text>
      </View>
    );
  }
  return (
    <View style={styles.card}>
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <Text style={styles.headerEmoji}>🎟️</Text>
          <Text style={styles.headerText}>{list.unread ? `${list.unread} unread event update${list.unread === 1 ? "" : "s"}` : "Event updates"}</Text>
        </View>
        {unreadShown.length ? (
          <TouchableOpacity onPress={() => onMarkAllRead?.(unreadShown)} hitSlop={8} accessibilityRole="button">
            <Text style={styles.headerAction}>Mark read</Text>
          </TouchableOpacity>
        ) : null}
      </View>
      {items.map((item) => (
        <Row key={item.id || item.ref} item={item} onOpen={onOpen} />
      ))}
      <TouchableOpacity style={styles.footer} onPress={onSeeAll} accessibilityRole="button">
        <Text style={styles.footerText}>Open event updates</Text>
        <Ionicons name="chevron-forward" size={14} color={INK} />
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { marginTop: 10, width: "100%", borderRadius: 18, backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: LINE, overflow: "hidden" },
  empty: { flexDirection: "row", alignItems: "center", gap: 8, padding: 14 },
  emptyText: { color: INK, fontSize: 13, fontFamily: fonts.medium },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 14, paddingTop: 12, paddingBottom: 8 },
  headerLeft: { flexDirection: "row", alignItems: "center", gap: 6, flexShrink: 1 },
  headerEmoji: { fontSize: 14 },
  headerText: { color: INK, fontSize: 13, fontFamily: fonts.bold },
  headerAction: { color: GREEN, fontSize: 12, fontFamily: fonts.semiBold },
  row: { flexDirection: "row", alignItems: "center", gap: 11, paddingVertical: 10, paddingHorizontal: 14, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: LINE },
  rowUnread: { backgroundColor: "#F6FBF8" },
  thumbWrap: { width: 40, height: 40 },
  thumb: { width: 40, height: 40, borderRadius: 12, backgroundColor: "#EEE" },
  badge: { position: "absolute", right: -3, bottom: -3, width: 17, height: 17, borderRadius: 9, alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: "#FFF" },
  title: { color: INK, fontSize: 13, fontFamily: fonts.medium },
  titleUnread: { fontFamily: fonts.bold },
  body: { color: "#3F3F46", fontSize: 12, fontFamily: fonts.regular, marginTop: 2 },
  meta: { color: MUTED, fontSize: 11, fontFamily: fonts.regular, marginTop: 3 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: GREEN },
  footer: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 4, paddingVertical: 11, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: LINE },
  footerText: { color: INK, fontSize: 12, fontFamily: fonts.semiBold },
});
