import { Ionicons } from "@expo/vector-icons";
import {
  ActivityIndicator,
  Image,
  Modal,
  Pressable,
  ScrollView,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { fonts } from "@/constants/typography";
import { LUMA } from "@/components/events/EventsHome";

const FONT = {
  heading: fonts.oswaldSemiBold,
  body: fonts.regular,
  bodyBold: fonts.semiBold,
};

export default function EventsMessagesInbox({
  visible,
  conversations = [],
  loading = false,
  onClose,
  onOpenConversation,
  onUnarchive,
}) {
  const insets = useSafeAreaInsets();
  if (!visible) return null;

  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: LUMA.bg }}>
        <View
          style={{
            paddingTop: Math.max(insets.top, 8),
            paddingHorizontal: 16,
            paddingBottom: 12,
            flexDirection: "row",
            alignItems: "center",
            borderBottomWidth: 1,
            borderBottomColor: "rgba(255,255,255,0.08)",
          }}
        >
          <TouchableOpacity onPress={onClose} hitSlop={10} style={{ padding: 4, marginRight: 8 }}>
            <Ionicons name="chevron-back" size={24} color={LUMA.text} />
          </TouchableOpacity>
          <Text style={{ color: LUMA.text, fontFamily: FONT.heading, fontSize: 22 }}>
            Archived
          </Text>
        </View>

        {loading ? (
          <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
            <ActivityIndicator color={LUMA.accent} />
          </View>
        ) : (
          <ScrollView
            contentContainerStyle={{
              paddingBottom: Math.max(insets.bottom, 24),
              flexGrow: 1,
            }}
          >
            {(conversations || []).length === 0 ? (
              <View style={{ padding: 36, alignItems: "center" }}>
                <Ionicons name="file-tray-outline" size={48} color={LUMA.textDim} />
                <Text
                  style={{
                    marginTop: 16,
                    color: LUMA.textDim,
                    fontFamily: FONT.body,
                    textAlign: "center",
                    lineHeight: 20,
                  }}
                >
                  Archived conversations will appear here.
                </Text>
              </View>
            ) : (
              (conversations || []).map((c) => (
                <Pressable
                  key={c.id}
                  onPress={() => onOpenConversation?.(c)}
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    paddingHorizontal: 16,
                    paddingVertical: 12,
                    gap: 12,
                  }}
                >
                  {c.avatar ? (
                    <Image
                      source={{ uri: c.avatar }}
                      style={{ width: 48, height: 48, borderRadius: 24 }}
                    />
                  ) : (
                    <View
                      style={{
                        width: 48,
                        height: 48,
                        borderRadius: 24,
                        backgroundColor: "#F97316",
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      <Text style={{ color: "#111", fontFamily: FONT.bodyBold, fontSize: 16 }}>
                        {String(c.name || "?").charAt(0).toUpperCase()}
                      </Text>
                    </View>
                  )}
                  <View style={{ flex: 1 }}>
                    <Text
                      style={{ color: LUMA.text, fontFamily: FONT.bodyBold, fontSize: 15 }}
                      numberOfLines={1}
                    >
                      {c.name}
                    </Text>
                    <Text
                      style={{ color: LUMA.textDim, fontFamily: FONT.body, fontSize: 13, marginTop: 2 }}
                      numberOfLines={1}
                    >
                      {c.preview || ""}
                    </Text>
                  </View>
                  <TouchableOpacity
                    onPress={() => onUnarchive?.(c)}
                    hitSlop={8}
                    style={{
                      paddingHorizontal: 10,
                      paddingVertical: 6,
                      borderRadius: 12,
                      backgroundColor: LUMA.surfaceAlt,
                    }}
                  >
                    <Text style={{ color: LUMA.accent, fontFamily: FONT.bodyBold, fontSize: 12 }}>
                      Unarchive
                    </Text>
                  </TouchableOpacity>
                </Pressable>
              ))
            )}
          </ScrollView>
        )}
      </View>
    </Modal>
  );
}
