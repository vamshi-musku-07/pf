import { Ionicons } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import {
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useAppearance } from "@/context/AppearanceContext";
import { fonts } from "@/constants/typography";
import { BACK_TO_HOME, getBackToParam, goBackTo } from "@/lib/navigationBack";

export default function SearchScreen() {
  const router = useRouter();
  const params = useLocalSearchParams();
  const backTo = getBackToParam(params);
  const { isDark } = useAppearance();
  const [query, setQuery] = useState("");

  const bg = isDark ? "#121214" : "#F8F9FA";
  const surface = isDark ? "#1C1C1E" : "#FFFFFF";
  const text = isDark ? "#F5F5F7" : "#111827";
  const muted = isDark ? "#71717A" : "#9CA3AF";
  const border = isDark ? "#2A2A2E" : "#E5E7EB";

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: bg }]} edges={["top"]}>
      <StatusBar barStyle={isDark ? "light-content" : "dark-content"} />
      <View style={styles.top}>
        <TouchableOpacity
          onPress={() => goBackTo(router, backTo, BACK_TO_HOME)}
          hitSlop={12}
          style={styles.back}
        >
          <Ionicons name="chevron-back" size={24} color={text} />
        </TouchableOpacity>
        <View
          style={[
            styles.field,
            { backgroundColor: surface, borderColor: border },
          ]}
        >
          <Ionicons name="search-outline" size={18} color={muted} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search teams, players, events…"
            placeholderTextColor={muted}
            autoFocus
            returnKeyType="search"
            style={[styles.input, { color: text, fontFamily: fonts.medium }]}
          />
          {query.length > 0 ? (
            <TouchableOpacity onPress={() => setQuery("")} hitSlop={8}>
              <Ionicons name="close-circle" size={18} color={muted} />
            </TouchableOpacity>
          ) : null}
        </View>
      </View>

      <View style={styles.empty}>
        <Text style={[styles.emptyTitle, { color: text }]}>Search</Text>
        <Text style={[styles.emptyBody, { color: muted }]}>
          {query.trim()
            ? `No results yet for “${query.trim()}”`
            : "Start typing to find teams, players, and events."}
        </Text>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  top: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 12,
    paddingBottom: 12,
  },
  back: { padding: 4 },
  field: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 12,
    height: 44,
  },
  input: {
    flex: 1,
    fontSize: 15,
    paddingVertical: 0,
  },
  empty: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 32,
  },
  emptyTitle: {
    fontFamily: fonts.oswaldBold,
    fontSize: 22,
    marginBottom: 6,
  },
  emptyBody: {
    fontFamily: fonts.regular,
    fontSize: 14,
    textAlign: "center",
    lineHeight: 20,
  },
});
