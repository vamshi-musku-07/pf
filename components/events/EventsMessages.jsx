import { Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";
import { useMemo, useState } from "react";
import {
  Image,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { fonts } from "@/constants/typography";
import { LUMA } from "@/components/events/EventsHome";
import { MessagesSkeleton } from "@/components/events/EventsSkeleton";

/** Meetup layout on Events dark charcoal palette. */
const UI = {
  bg: LUMA.bg,
  text: LUMA.text,
  textSecondary: LUMA.textDim,
  textMuted: LUMA.textFaint,
  chipIdle: LUMA.chipIdle,
  chipActive: LUMA.accent,
  tray: LUMA.surfaceAlt,
  unread: LUMA.accent,
  badge: "#EF4444",
  checkRead: "#60A5FA",
  checkSent: LUMA.textFaint,
  fab: "#FFFFFF",
  fabIcon: "#111111",
  rowGlass: "rgba(255,255,255,0.06)",
  rowGlassBorder: "rgba(255,255,255,0.08)",
  rowPressed: "rgba(255,255,255,0.10)",
  avatarFallback: LUMA.avatarFallback,
};

const FONT = {
  heading: fonts.oswaldBold,
  headingSemi: fonts.oswaldSemiBold,
  side: fonts.semiBold,
  sideBold: fonts.bold,
  body: fonts.regular,
  bodyMedium: fonts.medium,
};

const EMPTY_ART = require("@/assets/images/events/messages-empty.png");
const TITLE_ICON = require("@/assets/images/events/messages-title-icon.png");

function formatMessageTime(value) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";

  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const startOfThat = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const dayDiff = Math.round((startOfToday - startOfThat) / 86400000);

  if (dayDiff === 0) {
    return date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  }
  if (dayDiff === 1) return "Yesterday";
  if (dayDiff < 7) {
    return date.toLocaleDateString([], { weekday: "short" });
  }
  return date.toLocaleDateString([], { month: "short", day: "numeric" });
}

function FilterChip({ label, active, badge, onPress }) {
  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.85}
      style={[styles.chip, active ? styles.chipActive : styles.chipIdle]}
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
    >
      <Text style={[styles.chipText, active ? styles.chipTextActive : styles.chipTextIdle]}>
        {label}
      </Text>
      {badge > 0 ? (
        <View style={styles.chipBadge} pointerEvents="none">
          <Text style={styles.chipBadgeText}>{badge > 99 ? "99+" : String(badge)}</Text>
        </View>
      ) : null}
    </TouchableOpacity>
  );
}

function ConversationRow({ conversation, onPress }) {
  const outgoing = !!conversation.outgoing;
  const seen = !!conversation.seen;
  const unread = !!conversation.unread;

  return (
    <Pressable
      onPress={() => onPress?.(conversation)}
      style={({ pressed }) => [
        styles.row,
        pressed && { backgroundColor: UI.rowPressed, borderColor: UI.rowGlassBorder },
      ]}
    >
      {conversation.avatar ? (
        <Image source={{ uri: conversation.avatar }} style={styles.avatar} />
      ) : (
        <View style={[styles.avatar, styles.avatarFallback]}>
          <Text style={styles.avatarLetter}>
            {String(conversation.name || "?").charAt(0).toUpperCase()}
          </Text>
        </View>
      )}

      <View style={styles.rowMain}>
        <View style={styles.rowTop}>
          <Text style={styles.rowName} numberOfLines={1}>
            {conversation.name}
          </Text>
          <Text style={styles.rowTime}>{formatMessageTime(conversation.lastMessageAt)}</Text>
        </View>

        <View style={styles.rowBottom}>
          <View style={styles.previewWrap}>
            {outgoing ? (
              <MaterialCommunityIcons
                name="check-all"
                size={16}
                color={seen ? UI.checkRead : UI.checkSent}
                style={{ marginRight: 4, marginTop: 1 }}
              />
            ) : null}
            <Text
              style={[styles.rowPreview, unread && styles.rowPreviewUnread]}
              numberOfLines={1}
            >
              {conversation.preview || "Say hi…"}
            </Text>
          </View>
          {unread ? <View style={styles.unreadDot} /> : null}
        </View>
      </View>
    </Pressable>
  );
}

export default function EventsMessages({
  conversations = [],
  refreshing = false,
  loading = false,
  onRefresh,
  onCompose,
  onOpenInbox,
  onOpenConversation,
}) {
  const insets = useSafeAreaInsets();
  const [filter, setFilter] = useState("all"); // all | unread

  const unreadCount = useMemo(
    () => (conversations || []).filter((c) => !!c.unread).length,
    [conversations]
  );

  const visible = useMemo(() => {
    const list = conversations || [];
    if (filter === "unread") return list.filter((c) => !!c.unread);
    return list;
  }, [conversations, filter]);

  const isEmpty = !loading && visible.length === 0;

  return (
    <View style={styles.root}>
      <View style={[styles.header, { paddingTop: Math.max(insets.top, 8) }]}>
        <View style={styles.titleRow}>
          <View style={styles.titleLeft}>
            <Text style={styles.title}>Messages</Text>
            <Image source={TITLE_ICON} style={styles.titleIcon} resizeMode="contain" />
          </View>

          <TouchableOpacity
            onPress={onOpenInbox}
            activeOpacity={0.85}
            style={styles.inboxBtn}
            hitSlop={8}
            accessibilityLabel="Archived inbox"
          >
            <Ionicons name="file-tray-outline" size={18} color={UI.text} />
          </TouchableOpacity>
        </View>

        <View style={styles.chips}>
          <FilterChip
            label="All messages"
            active={filter === "all"}
            onPress={() => setFilter("all")}
          />
          <FilterChip
            label="Unread"
            active={filter === "unread"}
            badge={unreadCount}
            onPress={() => setFilter("unread")}
          />
        </View>
      </View>

      <View style={{ flex: 1 }}>
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={{
            paddingBottom: 110,
            flexGrow: isEmpty ? 1 : undefined,
          }}
          showsVerticalScrollIndicator={false}
          refreshControl={
            onRefresh ? (
              <RefreshControl
                refreshing={!!refreshing}
                onRefresh={onRefresh}
                tintColor={UI.chipActive}
                colors={[UI.chipActive]}
              />
            ) : undefined
          }
        >
          {loading ? (
            <View style={{ paddingTop: 8 }}>
              <MessagesSkeleton />
            </View>
          ) : isEmpty ? (
            <View style={styles.emptyWrap}>
              <Image source={EMPTY_ART} style={styles.emptyArt} resizeMode="contain" />
              <Text style={styles.emptyTitle}>
                {filter === "unread"
                  ? "You're all caught up"
                  : "This space is feeling a little... empty"}
              </Text>
              <Text style={styles.emptyBody}>
                {filter === "unread"
                  ? "No unread messages right now."
                  : "Why not be the first to say hi? Hit that pen icon and slide into a new convo."}
              </Text>
            </View>
          ) : (
            <View style={{ paddingTop: 4 }}>
              {visible.map((c) => (
                <ConversationRow
                  key={c.id}
                  conversation={c}
                  onPress={onOpenConversation}
                />
              ))}
            </View>
          )}
        </ScrollView>

        <TouchableOpacity
          onPress={onCompose}
          activeOpacity={0.9}
          style={styles.fab}
          accessibilityLabel="New message"
        >
          <Ionicons name="pencil" size={22} color={UI.fabIcon} />
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: UI.bg,
  },
  header: {
    paddingHorizontal: 16,
    paddingBottom: 8,
    backgroundColor: UI.bg,
  },
  titleRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 14,
  },
  titleLeft: {
    flexDirection: "row",
    alignItems: "center",
  },
  title: {
    color: UI.text,
    fontSize: 30,
    fontFamily: FONT.heading,
    letterSpacing: 0.2,
  },
  titleIcon: {
    width: 22,
    height: 22,
    marginLeft: 8,
    marginTop: 2,
  },
  inboxBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: UI.tray,
    alignItems: "center",
    justifyContent: "center",
  },
  chips: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginBottom: 4,
  },
  chip: {
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 999,
    position: "relative",
  },
  chipActive: {
    backgroundColor: UI.chipActive,
  },
  chipIdle: {
    backgroundColor: UI.chipIdle,
  },
  chipText: {
    fontSize: 14,
    fontFamily: FONT.bodyMedium,
  },
  chipTextActive: {
    color: "#FFFFFF",
    fontFamily: FONT.sideBold,
  },
  chipTextIdle: {
    color: UI.text,
  },
  chipBadge: {
    position: "absolute",
    top: -5,
    right: -4,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 4,
    backgroundColor: UI.badge,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
    borderColor: UI.bg,
  },
  chipBadgeText: {
    color: "#FFFFFF",
    fontSize: 10,
    fontFamily: FONT.sideBold,
    lineHeight: 12,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    marginHorizontal: 12,
    marginBottom: 10,
    paddingHorizontal: 14,
    paddingVertical: 14,
    gap: 12,
    borderRadius: 18,
    backgroundColor: UI.rowGlass,
    borderWidth: 1,
    borderColor: UI.rowGlassBorder,
  },
  avatar: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: UI.chipIdle,
  },
  avatarFallback: {
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: UI.avatarFallback,
  },
  avatarLetter: {
    color: "#111",
    fontFamily: FONT.sideBold,
    fontSize: 18,
  },
  rowMain: {
    flex: 1,
    minWidth: 0,
  },
  rowTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  rowName: {
    flex: 1,
    color: UI.text,
    fontSize: 16,
    fontFamily: FONT.sideBold,
  },
  rowTime: {
    color: UI.textMuted,
    fontSize: 12,
    fontFamily: FONT.body,
  },
  rowBottom: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 4,
    gap: 8,
  },
  previewWrap: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    minWidth: 0,
  },
  rowPreview: {
    flex: 1,
    color: UI.textSecondary,
    fontSize: 14,
    fontFamily: FONT.body,
  },
  rowPreviewUnread: {
    color: UI.text,
    fontFamily: FONT.bodyMedium,
  },
  unreadDot: {
    width: 9,
    height: 9,
    borderRadius: 5,
    backgroundColor: UI.unread,
  },
  emptyWrap: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 36,
    paddingBottom: 40,
    minHeight: 420,
  },
  emptyArt: {
    width: 220,
    height: 220,
    marginBottom: 20,
  },
  emptyTitle: {
    color: UI.text,
    fontSize: 20,
    fontFamily: FONT.headingSemi,
    textAlign: "center",
    marginBottom: 10,
    lineHeight: 26,
  },
  emptyBody: {
    color: UI.textSecondary,
    fontSize: 14,
    fontFamily: FONT.body,
    textAlign: "center",
    lineHeight: 20,
    maxWidth: 300,
  },
  fab: {
    position: "absolute",
    right: 18,
    bottom: 18,
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: UI.fab,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#000",
    shadowOpacity: 0.35,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 8,
  },
});
