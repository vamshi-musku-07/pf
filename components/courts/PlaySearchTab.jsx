import { Ionicons } from "@expo/vector-icons";
import { useMemo, useState } from "react";
import {
  Dimensions,
  Image,
  Pressable,
  ScrollView,
  TextInput,
  View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useVenueDetail } from "./VenueDetailContext";
import { playImageUrl } from "./courtsApi";
import { useHomeTheme } from "./usePlayTheme";
import Text, { FONT } from "./PlayText";

const { width: SCREEN_WIDTH } = Dimensions.get("window");
const H_PADDING = 20;
const COL_GAP = 14;
const ROW_GAP = 14;
const ITEM_WIDTH = (SCREEN_WIDTH - H_PADDING * 2 - COL_GAP) / 2;
const THUMB_SIZE = 60;

const SPORT_CHIPS = [
  "Badminton",
  "Football",
  "Pickleball",
  "Cricket Nets",
  "Box Cricket",
  "Padel",
  "Tennis",
  "Basketball",
];

function searchThumb(venue) {
  const raw = venue.hero?.[0] || venue.gallery?.[0];
  if (typeof raw === "number") return raw;
  if (typeof raw === "string") return { uri: playImageUrl(raw, "thumb") };
  const image = venue.image;
  if (typeof image === "number") return image;
  if (image && typeof image === "object" && typeof image.uri === "string") {
    return { uri: playImageUrl(image.uri, "thumb") };
  }
  if (typeof image === "string") return { uri: playImageUrl(image, "thumb") };
  return image || null;
}

function matchesSport(venue, sport) {
  if (!sport) return true;
  const needle = sport.toLowerCase();
  return (venue.sports || []).some((item) => String(item).toLowerCase().includes(needle));
}

function VenueResultSkeleton() {
  const { colors, dark } = useHomeTheme();
  const bone = colors.surfaceMuted;

  return (
    <View
      style={[
        {
          width: ITEM_WIDTH,
          marginBottom: ROW_GAP,
          flexDirection: "row",
          alignItems: "center",
          backgroundColor: "#FAFAFA",
          borderRadius: 16,
          padding: 8,
          borderWidth: 1,
          borderColor: "#F0F0F0" },
        dark({
          backgroundColor: colors.surface,
          borderColor: colors.border }),
      ]}
    >
      <View
        style={{
          width: THUMB_SIZE,
          height: THUMB_SIZE,
          borderRadius: 14,
          backgroundColor: bone }}
      />
      <View style={{ marginLeft: 10, flex: 1, minWidth: 0 }}>
        <View style={{ height: 12, width: "88%", borderRadius: 6, backgroundColor: bone }} />
        <View style={{ marginTop: 8, height: 10, width: "55%", borderRadius: 6, backgroundColor: bone }} />
      </View>
    </View>
  );
}

function VenueResult({ venue, venues }) {
  const { openVenue } = useVenueDetail();
  const { colors, dark } = useHomeTheme();

  return (
    <Pressable
      className="active:opacity-85"
      style={[
        {
          width: ITEM_WIDTH,
          marginBottom: ROW_GAP,
          flexDirection: "row",
          alignItems: "center",
          backgroundColor: "#FAFAFA",
          borderRadius: 16,
          padding: 8,
          borderWidth: 1,
          borderColor: "#F0F0F0" },
        dark({
          backgroundColor: colors.surface,
          borderColor: colors.border }),
      ]}
      onPress={() => openVenue(venue, venues)}
    >
      <View
        style={[
          {
            width: THUMB_SIZE,
            height: THUMB_SIZE,
            borderRadius: 14,
            overflow: "hidden",
            backgroundColor: "#E5E7EB" },
          dark({ backgroundColor: colors.surfaceMuted }),
        ]}
      >
        <Image source={searchThumb(venue)} style={{ width: THUMB_SIZE, height: THUMB_SIZE }} resizeMode="cover" />
      </View>
      <View style={{ marginLeft: 10, flex: 1, minWidth: 0 }}>
        <Text
          style={[
            {
              fontSize: 13,
              lineHeight: 17,
              color: "#111827",
              fontFamily: FONT.headingSemi,
              letterSpacing: 0.15 },
            dark({ color: colors.text }),
          ]}
          numberOfLines={2}
        >
          {venue.name}
        </Text>
        <Text
          style={[
            {
              marginTop: 4,
              fontSize: 11,
              color: "#6B7280" },
            dark({ color: colors.textSecondary }),
          ]}
          numberOfLines={1}
        >
          {venue.distance} • {venue.area}
        </Text>
      </View>
    </Pressable>
  );
}

export default function PlaySearchTab({
  venues = [],
  loading = false,
  initialQuery = "",
}) {
  const insets = useSafeAreaInsets();
  const { colors, dark, icon } = useHomeTheme();
  const [query, setQuery] = useState(initialQuery || "");
  const [sport, setSport] = useState(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return venues.filter((venue) => {
      if (!matchesSport(venue, sport)) return false;
      if (!q) return true;
      const hay = `${venue.name} ${venue.area} ${venue.address} ${(venue.sports || []).join(" ")}`.toLowerCase();
      return hay.includes(q);
    });
  }, [query, sport, venues]);

  const hasQuery = query.trim().length > 0;

  return (
    <View className="flex-1 bg-white" style={dark({ backgroundColor: colors.bg })}>
      <View
        className="flex-row items-center px-5"
        style={{ paddingTop: insets.top + 10, paddingBottom: 4 }}
      >
        <Text
          className="flex-1 text-[18px] text-neutral-900"
          style={[
            { fontFamily: FONT.heading, letterSpacing: 0.2, fontSize: 20 },
            dark({ color: colors.text }),
          ]}
        >
          Search
        </Text>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          paddingHorizontal: H_PADDING,
          paddingBottom: 120 }}
      >
        <View
          style={[
            {
              marginTop: 8,
              flexDirection: "row",
              alignItems: "center",
              borderRadius: 16,
              borderWidth: 1,
              borderColor: "#E5E7EB",
              backgroundColor: "#F3F4F6",
              paddingHorizontal: 14,
              paddingVertical: 12 },
            dark({
              borderColor: colors.border,
              backgroundColor: colors.surfaceMuted }),
          ]}
        >
          <Ionicons name="search" size={18} color={icon("#9CA3AF", "textMuted")} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search turfs, sports, venues"
            placeholderTextColor={icon("#9CA3AF", "textMuted")}
            style={[
              {
                flex: 1,
                minWidth: 0,
                marginLeft: 10,
                padding: 0,
                fontSize: 15,
                color: "#111827" },
              dark({ color: colors.text }),
            ]}
            autoCorrect={false}
            autoCapitalize="none"
            returnKeyType="search"
          />
          {hasQuery ? (
            <Pressable onPress={() => setQuery("")} hitSlop={8}>
              <Ionicons name="close-circle" size={18} color={icon("#9CA3AF", "textMuted")} />
            </Pressable>
          ) : null}
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ paddingTop: 14, gap: 8 }}
        >
          {SPORT_CHIPS.map((chip) => {
            const selected = sport === chip;
            return (
              <Pressable
                key={chip}
                onPress={() => setSport(selected ? null : chip)}
                className="active:opacity-80"
                style={[
                  {
                    borderWidth: 1,
                    borderColor: selected ? "#111827" : "#E5E7EB",
                    backgroundColor: selected ? "#111827" : "#FFFFFF",
                    borderRadius: 999,
                    paddingHorizontal: 14,
                    paddingVertical: 8 },
                  dark({
                    borderColor: selected ? colors.cta : colors.border,
                    backgroundColor: selected ? colors.cta : colors.surface }),
                ]}
              >
                <Text
                  style={[
                    {
                      fontSize: 13,
                      color: selected ? "#FFFFFF" : "#111827" },
                    dark({ color: selected ? colors.ctaText : colors.text }),
                  ]}
                >
                  {chip}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        <Text
          className="mt-6 text-[17px] text-neutral-900"
          style={[
            { fontFamily: FONT.headingSemi, letterSpacing: 0.2, fontSize: 17 },
            dark({ color: colors.text }),
          ]}
        >
          {hasQuery || sport ? "Search results" : "Venues near you"}
        </Text>

        {loading ? (
          <View
            className="mt-3.5 flex-row flex-wrap"
            style={{ columnGap: COL_GAP, justifyContent: "flex-start" }}
          >
            {Array.from({ length: 6 }).map((_, index) => (
              <VenueResultSkeleton key={`search-skel-${index}`} />
            ))}
          </View>
        ) : filtered.length === 0 ? (
          <Text
            className="mt-6 text-center text-sm text-vybe-muted"
            style={dark({ color: colors.textMuted })}
          >
            No venues match your search.
          </Text>
        ) : (
          <View
            className="mt-3.5 flex-row flex-wrap"
            style={{ columnGap: COL_GAP, justifyContent: "flex-start" }}
          >
            {filtered.map((venue, index) => (
              <VenueResult
                key={venue.id ? String(venue.id) : `venue-${index}`}
                venue={venue}
                venues={filtered}
              />
            ))}
          </View>
        )}
      </ScrollView>
    </View>
  );
}
