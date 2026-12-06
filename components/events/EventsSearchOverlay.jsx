import { Ionicons } from "@expo/vector-icons";
import { useEffect, useRef, useState } from "react";
import {
  Dimensions,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { fonts } from "@/constants/typography";
import { LUMA } from "@/components/events/EventsHome";

const FONT = {
  headingSemi: fonts.oswaldSemiBold,
  side: fonts.semiBold,
  sideBold: fonts.bold,
  body: fonts.regular,
  bodyMedium: fonts.medium,
};

const SURFACE = "#1C1C1F";
const INPUT_BG = "#2A2A2E";
const ACCENT = LUMA.accent;
const SCREEN_H = Dimensions.get("window").height;
const CARD_H = Math.round(SCREEN_H * 0.6);

/**
 * Luma-style search overlay opened when Explore search is tapped.
 * Tabs: Events | Groups — query + location fields, history, browse CTA.
 */
export default function EventsSearchOverlay({
  visible,
  onClose,
  initialQuery = "",
  locationLabel = "",
  onSubmit,
  onBrowseGroups,
  recentSearches = [],
  onClearRecent,
  onRemoveRecent,
}) {
  const insets = useSafeAreaInsets();
  const inputRef = useRef(null);
  const [tab, setTab] = useState("events"); // events | groups
  const [query, setQuery] = useState(initialQuery);
  const [location, setLocation] = useState(locationLabel || "");

  useEffect(() => {
    if (visible) {
      setQuery(initialQuery || "");
      setLocation(locationLabel || "");
      const t = setTimeout(() => inputRef.current?.focus?.(), 280);
      return () => clearTimeout(t);
    }
  }, [visible, initialQuery, locationLabel]);

  const submit = () => {
    onSubmit?.({
      tab,
      query: String(query || "").trim(),
      location: String(location || "").trim(),
    });
  };

  const filteredRecent = (recentSearches || []).filter((item) => {
    if (!item) return false;
    if (typeof item === "string") return true;
    return !item.tab || item.tab === tab;
  });

  return (
    <Modal
      visible={!!visible}
      animationType="fade"
      transparent
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <Pressable style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.72)" }} onPress={onClose}>
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          pointerEvents="box-none"
        >
          {/* Top bar */}
          <Pressable
            onPress={(e) => e.stopPropagation?.()}
            style={{
              paddingTop: Math.max(insets.top, 10),
              paddingHorizontal: 16,
              paddingBottom: 10,
              flexDirection: "row",
              alignItems: "center",
            }}
          >
            <TouchableOpacity
              onPress={onClose}
              hitSlop={12}
              style={{ width: 40, height: 40, alignItems: "center", justifyContent: "center" }}
            >
              <Ionicons name="close" size={26} color="#B0B0B8" />
            </TouchableOpacity>

            <View style={{ flex: 1, flexDirection: "row", justifyContent: "center", gap: 28 }}>
              {["events", "groups"].map((key) => {
                const active = tab === key;
                const label = key === "events" ? "Events" : "Groups";
                return (
                  <TouchableOpacity key={key} onPress={() => setTab(key)} style={{ alignItems: "center", paddingBottom: 6 }}>
                    <Text
                      style={{
                        color: active ? ACCENT : "#9A9AA0",
                        fontSize: 16,
                        fontFamily: active ? FONT.sideBold : FONT.side,
                      }}
                    >
                      {label}
                    </Text>
                    <View
                      style={{
                        marginTop: 6,
                        height: 2,
                        width: active ? 36 : 0,
                        borderRadius: 1,
                        backgroundColor: ACCENT,
                      }}
                    />
                  </TouchableOpacity>
                );
              })}
            </View>

            <TouchableOpacity
              onPress={submit}
              style={{
                width: 40,
                height: 40,
                borderRadius: 20,
                backgroundColor: "#F2F2F3",
                alignItems: "center",
                justifyContent: "center",
              }}
              accessibilityLabel="Search"
            >
              <Ionicons name="search" size={18} color="#111" />
            </TouchableOpacity>
          </Pressable>

          {/* Main card — 60% of screen height */}
          <Pressable
            onPress={(e) => e.stopPropagation?.()}
            style={{
              height: CARD_H,
              marginHorizontal: 12,
              marginTop: 4,
              backgroundColor: SURFACE,
              borderRadius: 28,
              paddingTop: 16,
              paddingBottom: 8,
              overflow: "hidden",
            }}
          >
            <View style={{ paddingHorizontal: 14, gap: 10 }}>
              {/* Query field */}
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  backgroundColor: INPUT_BG,
                  borderRadius: 999,
                  paddingHorizontal: 14,
                  height: 48,
                }}
              >
                <Ionicons
                  name={tab === "events" ? "calendar-outline" : "people-outline"}
                  size={18}
                  color="#9A9AA0"
                />
                <TextInput
                  ref={inputRef}
                  value={query}
                  onChangeText={setQuery}
                  placeholder={tab === "events" ? "Search events..." : "Search groups..."}
                  placeholderTextColor="#7A7A82"
                  returnKeyType="search"
                  onSubmitEditing={submit}
                  style={{
                    flex: 1,
                    marginLeft: 10,
                    color: "#fff",
                    fontSize: 15,
                    fontFamily: FONT.body,
                    paddingVertical: 0,
                  }}
                />
                {!!query && (
                  <TouchableOpacity onPress={() => setQuery("")} hitSlop={8}>
                    <Ionicons name="close-circle" size={18} color="#7A7A82" />
                  </TouchableOpacity>
                )}
              </View>

              {/* Location field */}
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  backgroundColor: INPUT_BG,
                  borderRadius: 999,
                  paddingHorizontal: 14,
                  height: 48,
                }}
              >
                <Ionicons name="location-outline" size={18} color="#9A9AA0" />
                <TextInput
                  value={location}
                  onChangeText={setLocation}
                  placeholder="City or area"
                  placeholderTextColor="#7A7A82"
                  style={{
                    flex: 1,
                    marginLeft: 10,
                    color: "#fff",
                    fontSize: 15,
                    fontFamily: FONT.body,
                    paddingVertical: 0,
                  }}
                />
                {!!location && (
                  <TouchableOpacity onPress={() => setLocation("")} hitSlop={8}>
                    <Ionicons name="close-circle" size={18} color="#7A7A82" />
                  </TouchableOpacity>
                )}
              </View>
            </View>

            {/* Recent / results area */}
            <ScrollView
              style={{ flex: 1, marginTop: 8 }}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={{ paddingHorizontal: 8, paddingBottom: 16 }}
            >
              {filteredRecent.map((item, idx) => {
                const label = typeof item === "string" ? item : item?.query || item?.label || "";
                if (!label) return null;
                return (
                  <Pressable
                    key={`${label}-${idx}`}
                    onPress={() => {
                      setQuery(label);
                      onSubmit?.({ tab, query: label, location: String(location || "").trim() });
                    }}
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      paddingHorizontal: 12,
                      paddingVertical: 14,
                    }}
                  >
                    <Ionicons name="time-outline" size={20} color="#9A9AA0" />
                    <Text
                      style={{
                        flex: 1,
                        marginLeft: 12,
                        color: "#fff",
                        fontSize: 15,
                        fontFamily: FONT.body,
                      }}
                      numberOfLines={1}
                    >
                      {label}
                    </Text>
                    <TouchableOpacity
                      onPress={() => onRemoveRecent?.(item)}
                      hitSlop={10}
                    >
                      <Ionicons name="close" size={18} color="#7A7A82" />
                    </TouchableOpacity>
                  </Pressable>
                );
              })}
            </ScrollView>
          </Pressable>

          {/* Groups browse CTA */}
          {tab === "groups" ? (
            <Pressable onPress={(e) => e.stopPropagation?.()}>
              <TouchableOpacity
                activeOpacity={0.88}
                onPress={() => onBrowseGroups?.()}
                style={{
                  marginHorizontal: 12,
                  marginTop: 12,
                  backgroundColor: SURFACE,
                  borderRadius: 999,
                  height: 52,
                  paddingHorizontal: 16,
                  flexDirection: "row",
                  alignItems: "center",
                }}
              >
                <Ionicons name="people" size={20} color={ACCENT} />
                <Text
                  style={{
                    flex: 1,
                    marginLeft: 12,
                    color: "#fff",
                    fontSize: 15,
                    fontFamily: FONT.sideBold,
                  }}
                >
                  Browse popular groups
                </Text>
                <Ionicons name="chevron-forward" size={18} color="#9A9AA0" />
              </TouchableOpacity>
            </Pressable>
          ) : null}
        </KeyboardAvoidingView>
      </Pressable>
    </Modal>
  );
}
