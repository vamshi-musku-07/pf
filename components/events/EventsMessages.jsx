import { Ionicons } from "@expo/vector-icons";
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

const FONT = {
  heading: fonts.oswaldBold,
  headingSemi: fonts.oswaldSemiBold,
  side: fonts.semiBold,
  sideBold: fonts.bold,
  body: fonts.regular,
};

const EMPTY_ART = require("@/assets/images/events/messages-empty.png");
const TITLE_ICON = require("@/assets/images/events/messages-title-icon.png");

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
  const isEmpty = !(conversations || []).length;

  return (
    <View style={{ flex: 1, backgroundColor: LUMA.bg }}>
      <View
        style={{
          paddingTop: Math.max(insets.top, 8),
          paddingHorizontal: 16,
          paddingBottom: 10,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >
        <View style={{ flexDirection: "row", alignItems: "center" }}>
          <Text
            style={{
              color: LUMA.text,
              fontSize: 28,
              fontFamily: FONT.heading,
              letterSpacing: 0.2,
            }}
          >
            Messages
          </Text>
          <Image
            source={TITLE_ICON}
            style={{ width: 22, height: 22, marginLeft: 8, marginTop: 2 }}
            resizeMode="contain"
          />
        </View>

        <TouchableOpacity
          onPress={onOpenInbox}
          activeOpacity={0.85}
          style={styles.inboxBtn}
          hitSlop={8}
          accessibilityLabel="Inbox"
        >
          <Ionicons name="file-tray-outline" size={18} color={LUMA.text} />
        </TouchableOpacity>
      </View>

      <View style={{ flex: 1 }}>
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={{
            paddingBottom: 100,
            flexGrow: isEmpty ? 1 : undefined,
          }}
          showsVerticalScrollIndicator={false}
          refreshControl={
            onRefresh ? (
              <RefreshControl
                refreshing={!!refreshing}
                onRefresh={onRefresh}
                tintColor={LUMA.accent}
                colors={[LUMA.accent]}
              />
            ) : undefined
          }
        >
          {loading ? (
            <MessagesSkeleton />
          ) : isEmpty ? (
            <View style={styles.emptyWrap}>
              <Image source={EMPTY_ART} style={styles.emptyArt} resizeMode="contain" />
              <Text style={styles.emptyTitle}>This space is feeling a little... empty</Text>
              <Text style={styles.emptyBody}>
                Why not be the first to say hi? Hit that pen icon and slide into a new convo.
              </Text>
            </View>
          ) : (
            <View style={{ paddingTop: 8 }}>
              {(conversations || []).map((c) => (
                <Pressable
                  key={c.id}
                  onPress={() => onOpenConversation?.(c)}
                  style={styles.row}
                >
                  {c.avatar ? (
                    <Image source={{ uri: c.avatar }} style={styles.avatar} />
                  ) : (
                    <View style={[styles.avatar, styles.avatarFallback]}>
                      <Text style={{ color: "#111", fontFamily: FONT.sideBold, fontSize: 16 }}>
                        {String(c.name || "?").charAt(0).toUpperCase()}
                      </Text>
                    </View>
                  )}
                  <View style={{ flex: 1 }}>
                    <Text style={styles.rowName} numberOfLines={1}>
                      {c.name}
                    </Text>
                    <Text style={styles.rowPreview} numberOfLines={1}>
                      {c.preview || ""}
                    </Text>
                  </View>
                  {c.unread ? <View style={styles.unreadDot} /> : null}
                </Pressable>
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
          <Ionicons name="pencil" size={22} color="#111" />
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  inboxBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: "#2A2A2E",
    alignItems: "center",
    justifyContent: "center",
  },
  emptyWrap: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 36,
    paddingBottom: 40,
    minHeight: 440,
  },
  emptyArt: {
    width: 240,
    height: 240,
    marginBottom: 22,
  },
  emptyTitle: {
    color: LUMA.text,
    fontSize: 20,
    fontFamily: FONT.headingSemi,
    textAlign: "center",
    marginBottom: 10,
    lineHeight: 26,
    letterSpacing: 0.2,
  },
  emptyBody: {
    color: LUMA.textDim,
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
    backgroundColor: "#FFFFFF",
    borderWidth: 1.5,
    borderColor: "#111111",
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#000",
    shadowOpacity: 0.25,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 12,
    gap: 12,
  },
  avatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: LUMA.surfaceAlt,
  },
  avatarFallback: {
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#F97316",
  },
  rowName: {
    color: LUMA.text,
    fontSize: 15,
    fontFamily: FONT.sideBold,
  },
  rowPreview: {
    color: LUMA.textDim,
    fontSize: 13,
    fontFamily: FONT.body,
    marginTop: 2,
  },
  unreadDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: LUMA.accent,
  },
});
