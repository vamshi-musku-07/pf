import { Ionicons } from "@expo/vector-icons";
import { useMemo, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Image,
  Modal,
  Pressable,
  Text,
  TextInput,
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

export default function EventsComposeSheet({
  visible,
  contacts = [],
  loading = false,
  onClose,
  onSelectContact,
}) {
  const insets = useSafeAreaInsets();
  const [query, setQuery] = useState("");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return contacts;
    return contacts.filter(
      (c) =>
        String(c.name || "").toLowerCase().includes(q) ||
        String(c.userId || "").toLowerCase().includes(q)
    );
  }, [contacts, query]);

  if (!visible) return null;

  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: LUMA.bg }}>
        <View
          style={{
            paddingTop: Math.max(insets.top, 8),
            paddingHorizontal: 16,
            paddingBottom: 12,
            borderBottomWidth: 1,
            borderBottomColor: "rgba(255,255,255,0.08)",
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", marginBottom: 12 }}>
            <TouchableOpacity onPress={onClose} hitSlop={10} style={{ padding: 4, marginRight: 8 }}>
              <Ionicons name="close" size={24} color={LUMA.text} />
            </TouchableOpacity>
            <Text style={{ color: LUMA.text, fontFamily: FONT.heading, fontSize: 22 }}>
              New message
            </Text>
          </View>
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              backgroundColor: LUMA.surfaceAlt,
              borderRadius: 12,
              paddingHorizontal: 12,
              height: 44,
            }}
          >
            <Ionicons name="search" size={18} color={LUMA.textDim} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder="Search people from your events"
              placeholderTextColor={LUMA.textFaint || "#6B6B70"}
              style={{
                flex: 1,
                marginLeft: 8,
                color: LUMA.text,
                fontFamily: FONT.body,
                fontSize: 15,
              }}
              autoFocus
            />
          </View>
        </View>

        {loading ? (
          <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
            <ActivityIndicator color={LUMA.accent} />
          </View>
        ) : (
          <FlatList
            data={filtered}
            keyExtractor={(item) => item.userId}
            contentContainerStyle={{
              paddingVertical: 8,
              paddingBottom: Math.max(insets.bottom, 24),
              flexGrow: 1,
            }}
            ListEmptyComponent={
              <View style={{ padding: 32, alignItems: "center" }}>
                <Text
                  style={{
                    color: LUMA.textDim,
                    fontFamily: FONT.body,
                    textAlign: "center",
                    lineHeight: 20,
                  }}
                >
                  {contacts.length === 0
                    ? "Join or host an event to meet people you can message."
                    : "No matches."}
                </Text>
              </View>
            }
            renderItem={({ item }) => (
              <Pressable
                onPress={() => onSelectContact?.(item)}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  paddingHorizontal: 16,
                  paddingVertical: 12,
                  gap: 12,
                }}
              >
                {item.avatar ? (
                  <Image
                    source={{ uri: item.avatar }}
                    style={{ width: 44, height: 44, borderRadius: 22 }}
                  />
                ) : (
                  <View
                    style={{
                      width: 44,
                      height: 44,
                      borderRadius: 22,
                      backgroundColor: "#F97316",
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <Text style={{ color: "#111", fontFamily: FONT.bodyBold, fontSize: 16 }}>
                      {String(item.name || "?").charAt(0).toUpperCase()}
                    </Text>
                  </View>
                )}
                <Text
                  style={{ flex: 1, color: LUMA.text, fontFamily: FONT.bodyBold, fontSize: 15 }}
                  numberOfLines={1}
                >
                  {item.name}
                </Text>
                <Ionicons name="chevron-forward" size={18} color={LUMA.textDim} />
              </Pressable>
            )}
          />
        )}
      </View>
    </Modal>
  );
}
