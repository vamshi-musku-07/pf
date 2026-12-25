import Svg, { Circle, Path } from "react-native-svg";
import { useStock, Seam } from "./Pass";
import { memo, useCallback, useEffect, useRef, useState } from "react";
import { View, useWindowDimensions } from "react-native";
import { Image } from "expo-image";
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  FadeIn,
  withTiming,
} from "react-native-reanimated";
import { me, recommendations } from "./players";
import { offerSeconds, searchSteps, searchDuration } from "./service";
import { Versus } from "./HeadToHead";
import { Button, Heading, Page, Photo, T, ink, lime, pulse, useMatch } from "./ui";

const DialFace = memo(function DialFace({ size, mark, track }) {
  const radius = size / 2;
  const ticks = Array.from({ length: 72 }, (_, i) => {
    const angle = (i * Math.PI) / 36;
    const inner = radius - (i % 6 === 0 ? 12 : 5);
    return (
      "M" +
      (radius + inner * Math.cos(angle)) +
      " " +
      (radius + inner * Math.sin(angle)) +
      "L" +
      (radius + (radius - 1) * Math.cos(angle)) +
      " " +
      (radius + (radius - 1) * Math.sin(angle))
    );
  }).join(" ");
  return (
    <Svg width={size} height={size} style={{ position: "absolute" }}>
      <Path d={ticks} stroke={mark} strokeWidth={1.6} opacity={0.48} />
      {[0.82, 0.6].map((k) => (
        <Circle
          key={k}
          cx={radius}
          cy={radius}
          r={radius * k}
          fill="none"
          stroke={track}
          strokeWidth={1.5}
        />
      ))}
    </Svg>
  );
});

function Contact({ size, phase, index, person }) {
  const { reduced, theme } = useMatch();
  const diameter = Math.round(size * 0.144);
  const pose = useAnimatedStyle(() => {
    const u = reduced ? 1 : Math.min(1, Math.max(0, (phase.value - 0.04 - index * 0.132) / 0.116));
    const reveal = 1 - Math.pow(1 - u, 3);
    const angle = -2.42 + index * 2.07 + phase.value * 0.47;
    return {
      opacity: reveal,
      transform: [
        { translateX: Math.cos(angle) * size * 0.41 },
        { translateY: Math.sin(angle) * size * 0.41 },
        { scale: 0.84 + 0.16 * reveal },
      ],
    };
  });
  return (
    <Animated.View
      style={[
        { position: "absolute", padding: 3, backgroundColor: theme.surface, borderRadius: size },
        pose,
      ]}
    >
      <Photo person={person} size={diameter} />
    </Animated.View>
  );
}

function Radar({ people }) {
  const { sport, reduced, theme } = useMatch();
  const { width, height } = useWindowDimensions();
  const size = Math.floor(Math.min(width - 60, 342, height * 0.415));
  const phase = useSharedValue(0);
  const c = useStock();
  const accent = c.dark ? lime : ink;
  useEffect(() => {
    if (!reduced) phase.value = withTiming(1, { duration: searchDuration, easing: Easing.linear });
    return () => cancelAnimation(phase);
  }, [phase, reduced]);
  const hand = useAnimatedStyle(() => ({ transform: [{ rotate: phase.value * 690 - 32 + "deg" }] }));
  const stroke = useAnimatedStyle(() => ({ width: phase.value * 100 + "%" }));
  return (
    <View style={{ alignItems: "center", gap: 22 }}>
      <View style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }}>
        <DialFace size={size} mark={theme.textDim} track={theme.border} />
        <Animated.View
          style={[{ position: "absolute", width: size, height: size, alignItems: "center" }, hand]}
        >
          <Svg width={size} height={size} style={{ position: "absolute" }}>
            <Circle
              cx={size / 2}
              cy={size / 2}
              r={size / 2 - 2}
              stroke={accent}
              strokeWidth={3}
              strokeDasharray={[size * 0.59, size * 3]}
              rotation={-157.8}
              originX={size / 2}
              originY={size / 2}
              fill="none"
            />
          </Svg>
          <View
            style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: accent, marginTop: -3 }}
          />
        </Animated.View>
        {people.slice(0, 3).map((person, index) => (
          <Contact key={person.id} {...{ person, index, size, phase }} />
        ))}
        <View style={{ padding: 5, borderRadius: size / 2, borderWidth: 2.5, borderColor: lime }}>
          <Photo person={me} size={Math.round(size * 0.423)} />
          <Image
            source={sport.image}
            style={{
              width: size * 0.21,
              height: size * 0.21,
              position: "absolute",
              bottom: -5,
              right: -8,
            }}
            contentFit="contain"
          />
        </View>
      </View>
      {!reduced && (
        <View
          style={{
            width: 100,
            height: 3,
            borderRadius: 2,
            backgroundColor: theme.border,
            overflow: "hidden",
          }}
        >
          <Animated.View style={[stroke, { height: 3, backgroundColor: accent }]} />
        </View>
      )}
    </View>
  );
}

function Timer({ expires, onEnd }) {
  const [left, set] = useState(offerSeconds);
  const { theme, reduced } = useMatch();
  const width = useSharedValue(1);
  useEffect(() => {
    if (!reduced)
      width.value = withTiming(0, { duration: Math.max(0, expires - Date.now()), easing: Easing.linear });
    const tick = setInterval(() => {
      const n = Math.ceil((expires - Date.now()) / 1000);
      if (n <= 0) onEnd();
      else set(n);
    }, 200);
    return () => {
      clearInterval(tick);
      cancelAnimation(width);
    };
  }, [expires, onEnd, reduced, width]);
  const bar = useAnimatedStyle(() => ({
    width: 100 * (reduced ? left / offerSeconds : width.value) + "%",
  }));
  return (
    <View style={{ gap: 10 }}>
      <T style={{ textAlign: "center" }}>{left}s to accept</T>
      <View style={{ backgroundColor: theme.border, height: 6, borderRadius: 3, overflow: "hidden" }}>
        <Animated.View style={[bar, { height: 6, backgroundColor: lime }]} />
      </View>
    </View>
  );
}

export default function Search({ navigation, route }) {
  const { api, sport, filters, area, simulation, state, reduced } = useMatch();
  const exclude = route.params?.exclude || [];
  const c = useStock();
  const [step, show] = useState(searchSteps[0]);
  const [offer, setOffer] = useState(null);
  const [error, fail] = useState("");
  const expire = useCallback(() => fail("Match offer expired"), []);
  const [waiting, setWaiting] = useState(false);
  const signal = useRef({ aborted: false });
  const task = useRef(null);
  const cancel = () => {
    signal.current.aborted = true;
    api.cancelMatchmaking(task.current);
  };
  useEffect(() => {
    const token = { aborted: false };
    signal.current = token;
    const search = api.startMatchmaking(
      { sport, area, filters, simulation, exclude: route.params?.exclude || [] },
      show,
    );
    task.current = search;
    search.result.then((result) => {
      if (token.aborted || result.cancelled) return;
      if (!result.opponent) return fail(result.timeout ? "Search timed out" : "No compatible opponents");
      pulse();
      setOffer({ opponent: result.opponent, expires: Date.now() + offerSeconds * 1000 });
    });
    return () => {
      token.aborted = true;
      api.cancelMatchmaking(search);
    };
  }, [api, sport, area, filters, simulation, route.params]);
  const back = () => {
    cancel();
    navigation.goBack();
  };
  const edit = () => {
    cancel();
    navigation.popTo("Discover", { preferences: true });
  };
  const another = () => {
    cancel();
    navigation.replace("Search", { exclude: offer ? [...exclude, offer.opponent.id] : [] });
  };

  const accept = async () => {
    if (signal.current.aborted || signal.current.accepting) return;
    if (Date.now() >= offer.expires) return expire();
    const token = signal.current;
    token.accepting = true;
    setWaiting(true);
    try {
      const match = await api.acceptMatch(
        { sport, area, filters, simulation, opponent: offer.opponent },
        token,
      );
      if (match && !token.aborted) navigation.replace("Courts", { id: match.id });
    } catch (e) {
      if (!token.aborted) fail(e.message);
    }
  };
  const center = { textAlign: "center" };
  const details = (
    <T style={center} dim>
      {sport.name} · {filters.format} · {filters.type} · {filters.radius} km
    </T>
  );
  if (error)
    return (
      <Page title="Find a challenge" center back={back}>
        <Heading size={26} style={center}>
          {error}
        </Heading>
        {details}
        <Button onPress={another}>Search again</Button>
        <Button kind="secondary" onPress={edit}>
          Edit preferences
        </Button>
        <Button kind="link" onPress={() => navigation.replace("Host")}>
          Schedule a game
        </Button>
      </Page>
    );
  if (!offer)
    return (
      <Page
        title="Find a challenge"
        center
        back={back}
        footer={
          <>
            <Button kind="secondary" onPress={back}>
              Cancel search
            </Button>
            <Button kind="link" onPress={edit}>
              Edit preferences
            </Button>
          </>
        }
      >
        <Radar
          people={recommendations(sport, area, filters).filter(
            (p) =>
              !exclude.includes(p.id) &&
              !state.challenges.some(
                (m) => m.sport === sport.name && m.opponent === p.id && m.status !== "Completed",
              ),
          )}
        />
        <View style={{ alignItems: "center", gap: 7 }}>
          <T dim face="extraBold" size={11} style={{ letterSpacing: 1.4 }}>
            {area.name.toUpperCase()} · {filters.radius} KM
          </T>
          <Animated.View key={step} entering={reduced ? undefined : FadeIn.duration(220)}>
            <T face="scoreDisplay" size={31} accessibilityLiveRegion="polite" style={center}>
              {step}
            </T>
          </Animated.View>
          <T dim>
            {sport.name} · {filters.format} · {filters.type}
          </T>
        </View>
      </Page>
    );
  const p = offer.opponent;
  return (
    <Page
      title="Find a challenge"
      center
      back={back}
      footer={
        <>
          <Button busy={waiting} onPress={accept}>
            {waiting ? "Waiting for opponent…" : "Accept Match"}
          </Button>
          <Button kind="link" onPress={waiting ? back : another}>
            {waiting ? "Cancel" : "Find Another"}
          </Button>
        </>
      }
    >
      <Animated.View entering={reduced ? undefined : FadeIn.duration(260)} style={{ gap: 14 }}>
        <T face="scoreDisplay" size={45} style={[center, { letterSpacing: 0.4 }]}>
          MATCH FOUND
        </T>
        <Versus opponent={p} />
        <Animated.View
          entering={reduced ? undefined : FadeIn.delay(210).duration(260)}
          style={{ gap: 9 }}
        >
          <T face="extraBold" size={18} color={c.dark ? lime : ink} style={center}>
            {p.compatible}% compatibility
          </T>
          {details}
          <T style={center}>
            {p.away} km away · {p.label}
          </T>
        </Animated.View>
        <Seam />
        {!waiting ? (
          <Timer expires={offer.expires} onEnd={expire} />
        ) : (
          <T style={center}>Waiting for {p.name.split(" ")[0]} to accept…</T>
        )}
      </Animated.View>
    </Page>
  );
}
