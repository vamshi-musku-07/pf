import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { fonts } from "@/constants/typography";

const INK = "#111111";
const MUTED = "#6B6B6B";
const LINE = "#E7E7E2";
const GREEN = "#00B665";
const RED = "#DC2626";

const timeAgo = (value) => {
  if (!value) return "";
  const t = new Date(value).getTime();
  if (Number.isNaN(t)) return "";
  const mins = Math.floor((Date.now() - t) / 60000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return days === 1 ? "Yesterday" : `${days}d ago`;
  return new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
};

function IconButton({ icon, color = INK, label, onPress, busy }) {
  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={busy}
      hitSlop={8}
      style={styles.iconBtn}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      {busy ? <ActivityIndicator size="small" color={MUTED} /> : <Ionicons name={icon} size={17} color={color} />}
    </TouchableOpacity>
  );
}

function Row({ item, onOpen, onMarkRead, onDelete }) {
  const [busy, setBusy] = useState(null);
  const run = async (kind, fn) => {
    if (busy) return;
    setBusy(kind);
    try {
      await fn();
    } finally {
      setBusy(null);
    }
  };
  const unread = !item.isRead;

  return (
    <View style={[styles.row, unread && styles.rowUnread]}>
      <TouchableOpacity
        style={styles.rowMain}
        activeOpacity={0.8}
        onPress={() => run("open", () => onOpen(item))}
        accessibilityRole="button"
        accessibilityLabel={`${unread ? "Unread. " : ""}${item.title}. ${item.body || ""}. Tap to open`}
      >
        <View style={[styles.thumb, { backgroundColor: item.iconBg || "#F2F2EE" }]}>
          <Ionicons name={item.icon || "notifications-outline"} size={18} color={item.iconColor || INK} />
        </View>
        <View style={{ flex: 1 }}>
          <View style={styles.titleLine}>
            <Text style={[styles.title, unread && styles.titleUnread]} numberOfLines={2}>
              {item.title}
            </Text>
            {unread ? <View style={styles.dot} /> : null}
          </View>
          {item.body ? (
            <Text style={styles.body} numberOfLines={2}>
              {item.body}
            </Text>
          ) : null}
          {item.time ? <Text style={styles.time}>{timeAgo(item.time)}</Text> : null}
        </View>
      </TouchableOpacity>
      <View style={styles.actions}>
        {unread ? (
          <IconButton icon="checkmark-done" color={GREEN} label="Mark as read" busy={busy === "read"} onPress={() => run("read", () => onMarkRead([item]))} />
        ) : null}
        <IconButton icon="trash-outline" color={RED} label="Delete notification" busy={busy === "delete"} onPress={() => run("delete", () => onDelete([item]))} />
      </View>
    </View>
  );
}

/**
 * Notifications Flash read out, as actionable rows: tap to open, mark read, delete.
 * State changes go through the same store as the Notifications screen.
 */
export default function FlashAINotificationList({ list, onOpen, onMarkRead, onDelete, onSeeAll }) {
  const items = list?.items || [];
  const unreadShown = items.filter((n) => !n.isRead);

  if (!items.length) {
    return (
      <View style={[styles.card, styles.empty]}>
        <Ionicons name="checkmark-circle" size={18} color={GREEN} />
        <Text style={styles.emptyText}>{list?.cleared ? "Done. Nothing left here." : "You're all caught up."}</Text>
      </View>
    );
  }

  return (
    <View style={styles.card}>
      <View style={styles.header}>
        <Text style={styles.headerText}>
          {list?.unreadTotal ? `${list.unreadTotal} unread` : "Notifications"}
        </Text>
        {unreadShown.length > 1 ? (
          <TouchableOpacity onPress={() => onMarkRead(unreadShown)} hitSlop={8} accessibilityRole="button">
            <Text style={styles.headerAction}>Mark all read</Text>
          </TouchableOpacity>
        ) : null}
      </View>
      {items.map((item) => (
        <Row key={item.id} item={item} onOpen={onOpen} onMarkRead={onMarkRead} onDelete={onDelete} />
      ))}
      <TouchableOpacity style={styles.footer} onPress={onSeeAll} accessibilityRole="button">
        <Text style={styles.footerText}>See all notifications</Text>
        <Ionicons name="chevron-forward" size={14} color={INK} />
      </TouchableOpacity>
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
    overflow: "hidden",
  },
  empty: { flexDirection: "row", alignItems: "center", gap: 8, padding: 14 },
  emptyText: { color: INK, fontSize: 13, fontFamily: fonts.medium },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 12,
    paddingTop: 10,
    paddingBottom: 6,
  },
  headerText: { color: MUTED, fontSize: 12, fontFamily: fonts.semiBold, textTransform: "uppercase", letterSpacing: 0.4 },
  headerAction: { color: GREEN, fontSize: 12, fontFamily: fonts.semiBold },
  row: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 10,
    paddingLeft: 12,
    paddingRight: 6,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: LINE,
  },
  rowUnread: { backgroundColor: "#F6FBF7" },
  rowMain: { flex: 1, flexDirection: "row", gap: 10, alignItems: "flex-start" },
  thumb: { width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center" },
  titleLine: { flexDirection: "row", alignItems: "center", gap: 6 },
  title: { flexShrink: 1, color: INK, fontSize: 13, fontFamily: fonts.medium },
  titleUnread: { fontFamily: fonts.bold },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: GREEN },
  body: { color: MUTED, fontSize: 12, fontFamily: fonts.regular, marginTop: 2 },
  time: { color: MUTED, fontSize: 11, fontFamily: fonts.regular, marginTop: 3 },
  actions: { flexDirection: "row", alignItems: "center" },
  iconBtn: { width: 34, height: 34, alignItems: "center", justifyContent: "center" },
  footer: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    paddingVertical: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: LINE,
  },
  footerText: { color: INK, fontSize: 12, fontFamily: fonts.semiBold },
});
