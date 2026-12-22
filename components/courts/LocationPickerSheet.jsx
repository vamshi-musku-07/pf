import { Ionicons } from "@expo/vector-icons";
import { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Dimensions,
  FlatList,
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { cityCatalogForMarket, resolveCityMarket } from "./cityCatalog";
import { useHomeTheme } from "./usePlayTheme";
import Text, { FONT } from "./PlayText";

const GAP = 10;
const SCREEN_W = Dimensions.get("window").width;
const H_PAD = 16;
const TILE = Math.floor((SCREEN_W - H_PAD * 2 - GAP * 2) / 3);

function chunkColumns(list) {
  const cols = [];
  for (let i = 0; i < list.length; i += 2) {
    cols.push(list.slice(i, i + 2));
  }
  return cols;
}

export default function LocationPickerSheet({
  visible,
  busy = false,
  currentLabel,
  place = null,
  onClose,
  onSelectCity,
  onUseCurrent,
}) {
  const insets = useSafeAreaInsets();
  const { isDark } = useHomeTheme();
  const [query, setQuery] = useState("");
  const detectedMarket = useMemo(() => resolveCityMarket(place), [place]);
  const [market, setMarket] = useState(detectedMarket);
  const catalog = useMemo(() => cityCatalogForMarket(market), [market]);

  useEffect(() => {
    if (!visible) return;
    setMarket(detectedMarket);
    setQuery("");
  }, [detectedMarket, visible]);

  const theme = useMemo(
    () =>
      isDark
        ? {
            bg: "#0B0B0F",
            search: "#1C1C24",
            card: "#16161C",
            tile: "#1C1C24",
            text: "#FFFFFF",
            muted: "#9CA3AF",
            divider: "#2A2A33",
            placeholder: "#6B7280",
            border: "#2A2A33",
            accent: "#FFFFFF",
            accentSoft: "rgba(255,255,255,0.12)",
          }
        : {
            bg: "#F7F7F8",
            search: "#FFFFFF",
            card: "#FFFFFF",
            tile: "#FFFFFF",
            text: "#111827",
            muted: "#6B7280",
            divider: "#E5E7EB",
            placeholder: "#9CA3AF",
            border: "#E5E7EB",
            accent: "#111111",
            accentSoft: "rgba(17,17,17,0.08)",
          },
    [isDark]
  );

  const q = query.trim().toLowerCase();

  const popular = useMemo(() => {
    if (!q) return catalog.popular;
    return catalog.popular.filter((c) => c.name.toLowerCase().includes(q));
  }, [catalog.popular, q]);

  const popularColumns = useMemo(() => chunkColumns(popular), [popular]);

  const cities = useMemo(() => {
    if (!q) return catalog.all;
    return catalog.all.filter((name) => name.toLowerCase().includes(q));
  }, [catalog.all, q]);

  const selectCity = (name) => {
    onSelectCity?.({
      label: name,
      primary: name,
      secondary: catalog.country,
      city: name,
      region: "",
      country: catalog.country,
      latitude: null,
      longitude: null,
    });
    setQuery("");
  };

  const listHeader = (
    <View>
      <View style={styles.headerRow}>
        <Pressable onPress={onClose} hitSlop={12} style={styles.backBtn}>
          <Ionicons name="chevron-down" size={26} color={theme.text} />
        </Pressable>
        <Text style={[styles.title, { color: theme.text, fontFamily: FONT.heading }]}>
          Location
        </Text>
      </View>

      <View
        style={[
          styles.marketToggle,
          { backgroundColor: theme.search, borderColor: theme.border },
        ]}
      >
        {[
          { id: "in", label: "India" },
          { id: "us", label: "USA" },
        ].map((option) => {
          const selected = market === option.id;
          return (
            <Pressable
              key={option.id}
              onPress={() => {
                setMarket(option.id);
                setQuery("");
              }}
              style={[
                styles.marketOption,
                selected && { backgroundColor: theme.accent },
              ]}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              accessibilityLabel={`Show ${option.label} cities`}
            >
              <Text
                style={[
                  styles.marketOptionText,
                  {
                    color: selected ? (isDark ? "#111111" : "#FFFFFF") : theme.muted,
                    fontFamily: FONT.bodySemi,
                  },
                ]}
              >
                {option.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <View
        style={[
          styles.searchBox,
          {
            backgroundColor: theme.search,
            borderColor: theme.border,
          },
        ]}
      >
        <Ionicons name="search" size={18} color={theme.placeholder} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Search city, area or locality"
          placeholderTextColor={theme.placeholder}
          style={[styles.searchInput, { color: theme.text }]}
          autoCorrect={false}
          returnKeyType="search"
        />
        {query.length > 0 ? (
          <Pressable onPress={() => setQuery("")} hitSlop={8}>
            <Ionicons name="close-circle" size={18} color={theme.placeholder} />
          </Pressable>
        ) : null}
      </View>

      <Pressable
        onPress={onUseCurrent}
        disabled={busy}
        style={[
          styles.currentCard,
          {
            backgroundColor: theme.card,
            borderColor: theme.accent,
          },
        ]}
      >
        <View style={[styles.currentIcon, { backgroundColor: theme.accentSoft }]}>
          {busy ? (
            <ActivityIndicator size="small" color={theme.accent} />
          ) : (
            <Ionicons name="locate" size={18} color={theme.accent} />
          )}
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text
            style={[
              styles.currentTitle,
              { color: theme.text, fontFamily: FONT.bodyBold },
            ]}
          >
            Use current location
          </Text>
          <Text
            style={[styles.currentSub, { color: theme.muted }]}
            numberOfLines={1}
          >
            {currentLabel || "Detecting nearby area…"}
          </Text>
        </View>
        <Ionicons name="chevron-forward" size={18} color={theme.muted} />
      </Pressable>

      {popular.length > 0 ? (
        <>
          <Text
            style={[
              styles.sectionTitle,
              { color: theme.text, fontFamily: FONT.headingSemi },
            ]}
          >
            Popular cities
          </Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.popularScroll}
          >
            {popularColumns.map((col, colIndex) => (
              <View key={`col-${colIndex}`} style={styles.popularCol}>
                {col.map((city) => (
                  <Pressable
                    key={city.id}
                    onPress={() => selectCity(city.name)}
                    style={[
                      styles.tile,
                      {
                        width: TILE,
                        backgroundColor: theme.tile,
                        borderColor: theme.border,
                      },
                    ]}
                  >
                    <Image
                      source={city.image}
                      style={styles.tileImage}
                      resizeMode="contain"
                    />
                    <Text
                      style={[
                        styles.tileLabel,
                        { color: theme.text, fontFamily: FONT.bodySemi },
                      ]}
                      numberOfLines={1}
                    >
                      {city.name}
                    </Text>
                  </Pressable>
                ))}
              </View>
            ))}
          </ScrollView>
        </>
      ) : null}

      <Text
        style={[
          styles.sectionTitle,
          { color: theme.text, fontFamily: FONT.headingSemi, marginTop: 8 },
        ]}
      >
        All cities
      </Text>
    </View>
  );

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      presentationStyle="overFullScreen"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <View
        style={[
          styles.root,
          {
            backgroundColor: theme.bg,
            paddingTop: insets.top + 6,
            paddingBottom: insets.bottom,
          },
        ]}
      >
        <FlatList
          data={cities}
          keyExtractor={(item) => item}
          ListHeaderComponent={listHeader}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingHorizontal: H_PAD, paddingBottom: 24 }}
          renderItem={({ item }) => (
            <Pressable
              onPress={() => selectCity(item)}
              style={[styles.cityRow, { borderBottomColor: theme.divider }]}
            >
              <Text
                style={[
                  styles.cityName,
                  { color: theme.text, fontFamily: FONT.bodySemi },
                ]}
              >
                {item}
              </Text>
            </Pressable>
          )}
          ListEmptyComponent={
            <Text style={{ color: theme.muted, paddingVertical: 24 }}>
              No cities match “{query.trim()}”
            </Text>
          }
        />
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 14,
    gap: 4,
  },
  backBtn: {
    paddingRight: 4,
    paddingVertical: 2,
  },
  title: {
    fontSize: 22,
    letterSpacing: -0.3,
  },
  marketToggle: {
    flexDirection: "row",
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 4,
    marginBottom: 12,
    gap: 4,
  },
  marketOption: {
    flex: 1,
    height: 36,
    borderRadius: 9,
    alignItems: "center",
    justifyContent: "center",
  },
  marketOptionText: {
    fontSize: 14,
  },
  searchBox: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
    height: 46,
    gap: 8,
    marginBottom: 14,
  },
  searchInput: {
    flex: 1,
    fontSize: 15,
    paddingVertical: 0,
  },
  currentCard: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1.5,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 14,
    gap: 12,
    marginBottom: 22,
  },
  currentIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  currentTitle: {
    fontSize: 15,
  },
  currentSub: {
    fontSize: 12,
    marginTop: 2,
  },
  sectionTitle: {
    fontSize: 17,
    marginBottom: 12,
  },
  popularScroll: {
    paddingRight: 8,
    marginBottom: 18,
    gap: GAP,
  },
  popularCol: {
    gap: GAP,
  },
  tile: {
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    paddingTop: 12,
    paddingBottom: 10,
    paddingHorizontal: 6,
    alignItems: "center",
  },
  tileImage: {
    width: TILE - 16,
    height: 64,
    backgroundColor: "transparent",
  },
  tileLabel: {
    fontSize: 12,
    textAlign: "center",
    marginTop: 6,
    paddingHorizontal: 2,
  },
  cityRow: {
    paddingVertical: 15,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  cityName: {
    fontSize: 15,
  },
});
