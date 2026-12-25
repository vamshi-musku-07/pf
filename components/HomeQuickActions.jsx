import { Image } from "expo-image";
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { FONT } from "@/app/team/teamTypography";
import { fonts } from "@/constants/typography";

const LIME = "#9AEA62";
const NAVY = "#081126";
const GAP = 10;

const CARD_H = 140;

const PRIMARY = {
  findMatch: {
    lines: ["Find a match", "near you", ""],
    art: require("../assets/images/home-chips/findmatch-pedestal.webp"),
    ratio: 413 / 420,
  },
  courts: {
    lines: ["Book", "courts", ""],
    art: require("../assets/images/home-chips/courts-pedestal.webp"),
    ratio: 392 / 420,
  },
};

function Tile({ onPress, label, style, children }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [style, pressed && { transform: [{ scale: 0.97 }], opacity: 0.92 }]}
    >
      {children}
    </Pressable>
  );
}

function PrimaryTile({ chip, wide, isDark, onPress }) {
  const copy = PRIMARY[chip.key];
  const [before, highlight, after] = copy.lines;
  const text = isDark ? "#FFFFFF" : "#141821";
  const artH = wide ? 124 : 94;
  return (
    <Tile
      label={`${chip.label}. ${copy.lines.filter(Boolean).join(" ")}`}
      onPress={onPress}
      style={[
        S.primary,
        wide ? S.primaryWide : S.primarySquare,
        {
          backgroundColor: isDark ? "#1A1F2B" : "#FFFFFF",
          borderColor: isDark ? "rgba(255,255,255,0.07)" : "rgba(8,17,38,0.05)",
        },
      ]}
    >
      <Image
        source={copy.art}
        style={[
          wide ? S.primaryArtWide : S.primaryArtSquare,
          { height: artH, width: artH * copy.ratio },
        ]}
        contentFit="contain"
        cachePolicy="memory-disk"
        recyclingKey={`home-action-${chip.key}`}
        transition={0}
      />
      <View style={wide ? S.primaryCopyWide : S.primaryCopySquare}>
        <Text style={[S.primaryLine, { color: text }]} numberOfLines={1}>
          {before}
        </Text>
        <View style={[S.highlight, { backgroundColor: isDark ? "rgba(154,234,98,0.16)" : "#E3F8D3" }]}>
          <Text style={[S.primaryLine, { color: isDark ? LIME : "#2E9A1C" }]} numberOfLines={1}>
            {highlight}
          </Text>
        </View>
        {after ? (
          <Text style={[S.primaryLine, { color: text }]} numberOfLines={1}>
            {after}
          </Text>
        ) : null}
      </View>
    </Tile>
  );
}

const SMALL_ART = {
  events: require("../assets/images/home-chips/tile-events.webp"),
  tournament: require("../assets/images/home-chips/tile-tournament.webp"),
  teams: require("../assets/images/home-chips/tile-teams.webp"),
  splitBill: require("../assets/images/home-chips/tile-split.webp"),
};

function SmallTile({ chip, isDark, width, onPress }) {
  return (
    <Tile label={chip.label} onPress={onPress} style={[S.small, { width }]}>
      <View
        style={[
          S.smallFrame,
          { width, height: width, borderColor: isDark ? "rgba(255,255,255,0.08)" : "rgba(8,17,38,0.05)" },
        ]}
      >
        <Image
          source={SMALL_ART[chip.key] || chip.icon3d}
          style={S.smallArt}
          contentFit="cover"
          cachePolicy="memory-disk"
          recyclingKey={`home-action-${chip.key}`}
          transition={0}
        />
      </View>
      <Text style={[S.smallLabel, { color: isDark ? "#FFFFFF" : NAVY }]} numberOfLines={1}>
        {chip.label}
      </Text>
    </Tile>
  );
}

/** Home quick actions: one featured action, one strong secondary, then compact utilities. */
export default function HomeQuickActions({ chips, isDark, onPress }) {
  const { width } = useWindowDimensions();
  const inner = width - 32;
  const featured = chips.find((c) => c.key === "findMatch");
  const second = chips.find((c) => c.key === "courts");
  const rest = chips.filter((c) => c !== featured && c !== second);
  const smallW = (inner - GAP * (rest.length - 1)) / rest.length;

  return (
    <View style={S.wrap}>
      <View style={S.row}>
        {featured ? (
          <PrimaryTile chip={featured} wide isDark={isDark} onPress={() => onPress(featured)} />
        ) : null}
        {second ? (
          <PrimaryTile chip={second} isDark={isDark} onPress={() => onPress(second)} />
        ) : null}
      </View>
      <View style={S.row}>
        {rest.map((chip) => (
          <SmallTile key={chip.key} chip={chip} isDark={isDark} width={smallW} onPress={() => onPress(chip)} />
        ))}
      </View>
    </View>
  );
}

const S = StyleSheet.create({
  wrap: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 10, gap: GAP },
  row: { flexDirection: "row", gap: GAP },
  primary: {
    height: CARD_H,
    borderRadius: 24,
    borderWidth: 1,
    overflow: "hidden",
    shadowColor: NAVY,
    shadowOpacity: 0.08,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    elevation: 2,
  },
  primaryWide: {
    flex: 1,
    justifyContent: "flex-start",
    padding: 13,
  },
  primarySquare: {
    width: CARD_H,
    justifyContent: "flex-start",
    padding: 13,
  },
  primaryArtWide: {
    position: "absolute",
    right: -10,
    bottom: -22,
  },
  primaryArtSquare: {
    position: "absolute",
    right: -8,
    bottom: -18,
  },
  primaryCopyWide: { alignItems: "flex-start", gap: 2, maxWidth: "62%" },
  primaryCopySquare: { alignItems: "flex-start", gap: 1 },
  primaryLine: { fontFamily: fonts.oswaldMedium, fontSize: 18, lineHeight: 23, letterSpacing: 0.2 },
  highlight: { borderRadius: 7, paddingHorizontal: 5, marginLeft: -5 },
  small: {
    alignItems: "center",
    gap: 7,
  },
  smallFrame: {
    borderRadius: 22,
    borderWidth: 1,
    overflow: "hidden",
  },
  smallArt: { width: "100%", height: "100%" },
  smallLabel: { fontFamily: FONT.heading, fontSize: 13, letterSpacing: 0.2 },
});
