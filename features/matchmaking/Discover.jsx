import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, View, useWindowDimensions } from "react-native";
import { Image } from "expo-image";
import { SafeAreaView } from "react-native-safe-area-context";
import Svg, { Path } from "react-native-svg";
import Animated, { FadeIn } from "react-native-reanimated";
import { sports, defaults } from "./sports";
import { me, recommendations } from "./players";
import {
  Button,
  Empty,
  Sheet,
  Heading,
  Icon,
  Photo,
  T,
  Tap,
  Line,
  grow,
  lime,
  pulse,
  row,
  spread,
  useMatch,
} from "./ui";
import { Location, Filters, Demo } from "./Preferences";
import { Games, Invitations } from "./Lists";
import Nearby from "./Nearby";
import { Seam } from "./Pass";

const HERO_CARD_BG = "#25282D";
const HERO_TEXT = "#F8FAFC";
const HERO_HAIRLINE = "rgba(255,255,255,0.22)";

/** Subtle looping pipe ribbon + corner sweep, matching the dark card reference. */
function HeroPipeArt() {
  return (
    <Svg
      pointerEvents="none"
      viewBox="0 0 360 320"
      preserveAspectRatio="xMidYMid slice"
      style={StyleSheet.absoluteFillObject}
    >
      <Path d="M0 0 H125 C95 55 75 110 0 140 Z" fill="rgba(255,255,255,0.035)" />
      <Path
        d="M175 340 C205 255 245 205 320 175 C365 158 370 112 318 112 C265 112 248 168 292 192 C335 215 365 200 390 175"
        stroke="#363A42"
        strokeWidth={22}
        strokeLinecap="round"
        fill="none"
      />
      <Path
        d="M320 112 C295 82 308 38 380 28"
        stroke="#363A42"
        strokeWidth={20}
        strokeLinecap="round"
        fill="none"
      />
    </Svg>
  );
}

function Hero({ open, navigation }) {
  const { sport, area, filters, exit, reduced, simulation } = useMatch();
  const { width } = useWindowDimensions();
  const c = {
    stock: HERO_CARD_BG,
    text: HERO_TEXT,
    accent: lime,
    inverse: "#0A0A0D",
    hairline: HERO_HAIRLINE,
  };
  const compact = width < 360;
  const imageSize = Math.min(176, width * 0.386);
  const side = compact ? 14 : 19;
  const disabled = simulation === "No profile";
  const previewPlayers = recommendations(sport, area, filters).slice(0, 3);
  return (
    <View
      style={{
        backgroundColor: c.stock,
        marginHorizontal: 12,
        marginTop: 6,
        borderRadius: 24,
        overflow: "hidden",
      }}
    >
      <HeroPipeArt />
      <View style={[spread, { paddingHorizontal: 8, paddingTop: 5 }]}>
        <Tap label="Back" onPress={exit} style={{ padding: 11 }}>
          <Icon name="arrow-back" size={23} color={c.text} />
        </Tap>
        <Tap
          label="Change area"
          onPress={() => open("location")}
          style={[row, { gap: 6, minHeight: 44, flexShrink: 1 }]}
        >
          <Icon name="location-outline" size={16} color={c.text} />
          <T face="bold" size={14} color={c.text}>
            {area.name}
          </T>
          <Icon name="chevron-down" size={13} color={c.text} />
        </Tap>
        <Tap label="Match preferences" onPress={() => open("filters")} style={{ padding: 11 }}>
          <Icon name="options-outline" size={22} color={c.text} />
        </Tap>
      </View>
      <View
        style={{
          paddingLeft: side,
          justifyContent: "center",
          minHeight: imageSize + 1,
          paddingVertical: 5,
        }}
      >
        <Animated.View
          key={sport.name}
          entering={reduced ? undefined : FadeIn.duration(220)}
          style={{ position: "absolute", right: side - 3, width: imageSize, height: imageSize }}
        >
          <Image source={sport.image} contentFit="contain" style={{ width: "100%", height: "100%" }} />
        </Animated.View>
        <Tap
          label="My player profile"
          onPress={() => navigation.push("Player", { id: 0 })}
          style={{ width: "55%", alignItems: "flex-start" }}
        >
          <T color={c.text} face="extraBold" size={compact ? 10 : 11} style={{ letterSpacing: 1.25 }}>
            {sport.name.toUpperCase()} RATING
          </T>
          <T
            face="scoreDisplay"
            color={c.accent}
            size={compact ? 74 : 88}
            style={{ letterSpacing: -1.8, lineHeight: compact ? 78 : 92, includeFontPadding: false }}
          >
            {me.rating}
          </T>
          <T color={c.text} face="bold" size={compact ? 11 : 13}>
            {me.division} · {me.winRate}% wins
          </T>
        </Tap>
      </View>
      <Seam color={c.hairline} />
      <View style={{ paddingHorizontal: side, gap: 7, paddingBottom: side }}>
        <Tap onPress={() => open("filters")} style={[spread, { minHeight: 29 }]} hitSlop={4}>
          <T face="semiBold" size={compact ? 11 : 13} color={c.text} style={{ flexShrink: 1 }}>
            {filters.format} · {filters.radius} km ·{" "}
            {filters.now
              ? "Available now"
              : filters.day + (filters.period !== "Any" ? " " + filters.period.toLowerCase() : "")}
          </T>
          <Icon name="chevron-down" size={14} color={c.text} />
        </Tap>
        <View style={[row, { gap: 9 }]}>
          <Tap
            label="Find Player"
            disabled={disabled}
            style={[
              row,
              {
                flex: 1.15,
                backgroundColor: c.accent,
                minHeight: 48,
                borderRadius: 13,
                gap: 7,
                justifyContent: "center",
              },
            ]}
            onPress={() => {
              pulse();
              navigation.push("Search");
            }}
          >
            <View style={[row, { marginRight: 2 }]}>
              {previewPlayers.map((p, idx) => (
                <Image
                  key={p.id}
                  source={p.photo}
                  contentFit="cover"
                  style={{
                    width: 24,
                    height: 24,
                    borderRadius: 999,
                    borderWidth: 2,
                    borderColor: c.accent,
                    marginLeft: idx === 0 ? 0 : -8,
                  }}
                />
              ))}
            </View>
            <T face="extraBold" color={c.inverse} size={compact ? 13 : 15}>
              Find Player
            </T>
          </Tap>
          <Tap
            label="Challenge a player"
            disabled={disabled}
            onPress={() => open("challenge")}
            style={[
              row,
              {
                flex: 1,
                borderColor: c.hairline,
                borderWidth: 1.5,
                borderRadius: 13,
                minHeight: 48,
                gap: 6,
                justifyContent: "center",
              },
            ]}
          >
            <T face="extraBold" size={compact ? 13 : 15} color={c.text}>
              Challenge
            </T>
            <Icon name="arrow-forward" size={16} color={c.text} />
          </Tap>
        </View>
      </View>
    </View>
  );
}

function ChallengePicker({ navigation, open }) {
  const { area, sport, filters, state, simulation } = useMatch();
  const candidates = recommendations(sport, area, filters).filter(
    (p) =>
      !state.challenges.some(
        (c) => c.opponent === p.id && c.status !== "Completed" && c.sport === sport.name,
      ),
  );
  return (
    <Sheet title="Choose an opponent" onClose={() => open(null)}>
      <T dim>
        {sport.name} · {filters.format} · {filters.radius} km
      </T>
      {simulation === "Offline" ? (
        <T>Reconnect to load players.</T>
      ) : candidates.length ? (
        candidates.map((p) => (
          <Tap
            key={p.id}
            label={"Challenge " + p.name}
            style={[row, { gap: 12 }]}
            onPress={() => {
              open(null);
              navigation.push("Challenge", { id: p.id });
            }}
          >
            <Photo person={p} size={54} />
            <View style={grow}>
              <T face="bold" size={16}>
                {p.name}
              </T>
              <T dim size={12}>
                {p.rating} · {p.label}
              </T>
            </View>
            <T face="scoreDisplay" size={25}>
              {p.compatible}%
            </T>
            <Icon name="arrow-forward" size={18} />
          </Tap>
        ))
      ) : (
        <Empty title="No new opponents">
          <Button onPress={() => open("filters")}>Edit preferences</Button>
        </Empty>
      )}
    </Sheet>
  );
}

function SportRail() {
  const { sport, selectSport, theme } = useMatch();
  return (
    <ScrollView
      horizontal
      bounces={false}
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={{ paddingHorizontal: 14, gap: 10, paddingTop: 16, paddingBottom: 6 }}
    >
      {sports.map((s) => {
        const selected = s === sport;
        return (
          <Tap
            key={s.name}
            label={s.name}
            selected={selected}
            onPress={() => {
              selectSport(s);
              pulse();
            }}
            style={{ alignItems: "center", width: 66, gap: 6 }}
          >
            <View
              style={{
                width: 54,
                height: 54,
                borderRadius: 30,
                backgroundColor: selected ? theme.surfaceAlt : "transparent",
                borderWidth: 2.5,
                borderColor: selected ? lime : "transparent",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Image source={s.image} style={{ width: 43, height: 43 }} contentFit="contain" />
            </View>
            <T
              face={selected ? "extraBold" : "semiBold"}
              color={selected ? theme.text : theme.textDim}
              size={11}
              numberOfLines={1}
            >
              {s.name}
            </T>
          </Tap>
        );
      })}
    </ScrollView>
  );
}

function Segments({ values, value, onChange }) {
  const { theme } = useMatch();
  const { width } = useWindowDimensions();
  return (
    <View style={[row, { backgroundColor: theme.surfaceAlt, borderRadius: 16, padding: 4, gap: 4 }]}>
      {values.map((v) => {
        const selected = v === value;
        return (
          <Tap
            key={v}
            selected={selected}
            onPress={() => onChange(v)}
            style={{
              flex: 1,
              minHeight: 40,
              borderRadius: 12,
              backgroundColor: selected ? theme.text : "transparent",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <T
              face={selected ? "extraBold" : "semiBold"}
              size={width < 350 ? 10 : width < 390 ? 11 : 12}
              color={selected ? theme.surface : theme.textDim}
              numberOfLines={1}
            >
              {v}
            </T>
          </Tap>
        );
      })}
    </View>
  );
}

export function PlayerRow({ p, navigation, index = 0 }) {
  const { state, sport, reduced } = useMatch();
  const { width } = useWindowDimensions();
  const invite = state.challenges.find(
    (c) => c.sport === sport.name && c.opponent === p.id && c.status !== "Completed",
  );
  const tiny = width < 365;
  const { theme } = useMatch();
  return (
    <Animated.View entering={reduced || index > 4 ? undefined : FadeIn.delay(index * 28).duration(190)}>
      <View style={[row, { gap: tiny ? 8 : 12, paddingVertical: 14 }]}>
        <Tap
          onPress={() => navigation.push("Player", { id: p.id })}
          style={[row, { flex: 1, gap: tiny ? 9 : 13 }]}
        >
          <View>
            <Photo person={p} size={tiny ? 52 : 64} />
            {p.slot.now && (
              <View
                style={{
                  width: 15,
                  height: 15,
                  borderRadius: 8,
                  position: "absolute",
                  right: 1,
                  bottom: 1,
                  backgroundColor: lime,
                  borderColor: theme.surface,
                  borderWidth: 2.5,
                }}
              />
            )}
          </View>
          <View style={[grow, { gap: 4 }]}>
            <View style={[row, { gap: 5 }]}>
              <T face="jakartaBold" size={tiny ? 14 : 16} style={{ flexShrink: 1 }}>
                {p.name}
              </T>
              {p.verified && <Icon name="checkmark-circle" size={14} />}
            </View>
            <T size={tiny ? 11 : 12} face="bold">
              {p.division} · {p.rating}
            </T>
            <T size={tiny ? 11 : 12} dim>
              {p.label} · {p.away} km
            </T>
            <T size={tiny ? 11 : 12} dim>
              {p.winRate}% wins · {p.record ? "Played before" : p.style}
            </T>
          </View>
        </Tap>
        <View style={{ alignItems: "center", gap: 4 }}>
          <View style={[row, { gap: 4 }]}>
            <T face="scoreDisplay" size={26}>
              {p.compatible}%
            </T>
            <T face="bold" size={11} dim>
              fit
            </T>
          </View>
          <Button
            small
            kind="secondary"
            style={{ paddingHorizontal: tiny ? 8 : 12 }}
            onPress={() =>
              invite
                ? navigation.push("Invitations", { status: invite.status })
                : navigation.push("Challenge", { id: p.id })
            }
          >
            {invite?.status || "Challenge"}
          </Button>
        </View>
      </View>
      <Line />
    </Animated.View>
  );
}

function Players({ nearby, open, navigation }) {
  const { sport, area, filters, simulation, setSearch, api, state } = useMatch();
  const [map, showMap] = useState(false);
  const [result, set] = useState({});
  useEffect(() => {
    let current = true;
    set({});
    const load = nearby && simulation !== "Offline" ? api.getNearbyPlayers : api.getRecommendedPlayers;
    load(sport, area, filters, simulation)
      .then((players) => {
        if (current) set({ players });
      })
      .catch((e) => {
        if (current) set({ error: e.message });
      });
    return () => {
      current = false;
    };
  }, [sport, area, filters, simulation, api, nearby]);
  if (result.error)
    return (
      <Empty title={result.error}>
        <Button onPress={() => setSearch({ simulation: "Normal" })}>Retry</Button>
      </Empty>
    );
  if (!result.players)
    return <ActivityIndicator accessibilityLabel="Loading players" style={{ padding: 44 }} />;
  const { players } = result;
  return (
    <>
      <View style={[spread, { paddingVertical: 3, gap: 6 }]}>
        <View style={grow}>
          <Heading size={18}>
            {nearby ? "NEARBY" : "BEST MATCHES"} · {players.length}
          </Heading>
          <T size={12} dim>
            {filters.now ? "Now" : filters.day + " · " + filters.period} · {filters.type}
          </T>
        </View>
        {nearby ? (
          <Button
            small
            kind="secondary"
            icon={map ? "list" : "map-outline"}
            onPress={() => showMap(!map)}
          >
            {map ? "List" : "Map"}
          </Button>
        ) : (
          <Tap
            label="Demo settings"
            style={[row, { gap: 6, minHeight: 44 }]}
            onPress={() => open("demo")}
          >
            <T dim size={12}>
              Demo
            </T>
            <Icon name="information-circle-outline" size={16} />
          </Tap>
        )}
      </View>
      {nearby && map ? (
        <Nearby players={players} navigation={navigation} />
      ) : (
        players.map((p, i) => <PlayerRow key={p.id} index={i} p={p} navigation={navigation} />)
      )}
      {!players.length && (
        <Empty title={nearby ? "No players nearby" : "No compatible players"}>
          <Button
            onPress={() =>
              setSearch({
                filters: { ...defaults(sport), period: "Any", day: "Any", radius: 20, budget: 500 },
              })
            }
          >
            Widen search to 20 km
          </Button>
          <Button kind="secondary" onPress={() => open("filters")}>
            Edit preferences
          </Button>
          <Button kind="secondary" onPress={() => navigation.push("Host")}>
            Host a game
          </Button>
          <Button
            kind="link"
            disabled={state.alerts.includes(sport.name)}
            onPress={() => api.notify(sport)}
          >
            {state.alerts.includes(sport.name) ? "Local alert saved" : "Notify me when available"}
          </Button>
        </Empty>
      )}
    </>
  );
}

export default function Discover({ navigation, route }) {
  const { theme, tab, setTab, sport, simulation, setSearch, reduced } = useMatch();
  const [sheet, open] = useState(null);
  useEffect(() => {
    if (route.params?.preferences) {
      open("filters");
      navigation.setParams({ preferences: false });
    }
  }, [navigation, route.params?.preferences]);
  const scroll = useRef(null),
    offsets = useRef({});
  const close = () => open(null);
  const switchTab = (t) => {
    setTab(t);
    pulse();
  };
  useEffect(() => {
    scroll.current?.scrollTo({ y: offsets.current[sport.name + tab] || 0, animated: false });
  }, [sport, tab]);
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.surface }}>
      <View style={{ width: "100%", maxWidth: 680, alignSelf: "center", flex: 1 }}>
        <ScrollView
          ref={scroll}
          bounces={false}
          overScrollMode="never"
          onScroll={(e) => {
            offsets.current[sport.name + tab] = e.nativeEvent.contentOffset.y;
          }}
          scrollEventThrottle={100}
          stickyHeaderIndices={[2]}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingBottom: 32 }}
        >
          <Hero open={open} navigation={navigation} />
          <View>
            <SportRail />
            {simulation === "No profile" && (
              <Empty title="No sports profile">
                <Button onPress={() => setSearch({ simulation: "Normal" })}>Use demo profile</Button>
              </Empty>
            )}
            {!["Normal", "No profile", "Offline"].includes(simulation) && (
              <Button kind="link" small onPress={() => open("demo")}>
                Demo · {simulation}
              </Button>
            )}
          </View>
          <View style={{ paddingHorizontal: 12, paddingVertical: 8, backgroundColor: theme.surface }}>
            <Segments
              values={["For You", "Nearby", "Open Games", "Challenges"]}
              value={tab}
              onChange={switchTab}
            />
          </View>
          <Animated.View
            key={sport.name + tab}
            entering={reduced ? undefined : FadeIn.duration(140)}
            style={{ paddingHorizontal: 18 }}
          >
            {simulation === "No profile" ? null : tab === "Challenges" ? (
              <Invitations navigation={navigation} />
            ) : tab === "Open Games" ? (
              <Games navigation={navigation} />
            ) : (
              <Players navigation={navigation} nearby={tab === "Nearby"} open={open} />
            )}
          </Animated.View>
        </ScrollView>
      </View>
      {sheet === "challenge" && <ChallengePicker navigation={navigation} open={open} />}
      {sheet === "filters" && <Filters onClose={close} />}
      {sheet === "location" && <Location onClose={close} />}
      {sheet === "demo" && <Demo onClose={close} />}
    </SafeAreaView>
  );
}
