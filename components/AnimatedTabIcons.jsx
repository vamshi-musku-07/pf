import { useEffect } from "react";
import { View } from "react-native";
import Svg, { Circle, Path, Rect } from "react-native-svg";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated";

const SIZE = 28;
const SPRING = { damping: 12, stiffness: 220, mass: 0.7 };

/** Build a smooth scalloped dial/gear path (matches the tactile Settings knob reference). */
function buildKnobPath(cx, cy, rOuter, rInner, teeth) {
  const pts = [];
  const step = (Math.PI * 2) / (teeth * 2);
  for (let i = 0; i < teeth * 2; i += 1) {
    const a = i * step - Math.PI / 2;
    const r = i % 2 === 0 ? rOuter : rInner;
    pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
  }
  const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const firstMid = mid(pts[pts.length - 1], pts[0]);
  let d = `M ${firstMid[0].toFixed(2)} ${firstMid[1].toFixed(2)}`;
  for (let i = 0; i < pts.length; i += 1) {
    const curr = pts[i];
    const next = pts[(i + 1) % pts.length];
    const m = mid(curr, next);
    d += ` Q ${curr[0].toFixed(2)} ${curr[1].toFixed(2)} ${m[0].toFixed(2)} ${m[1].toFixed(2)}`;
  }
  return `${d} Z`;
}

const KNOB_PATH = buildKnobPath(12, 12, 10.6, 9.2, 16);

function HomeIcon({ fill, cutout, focused }) {
  const scale = useSharedValue(1);
  const y = useSharedValue(0);

  useEffect(() => {
    if (!focused) return;
    scale.value = withSequence(
      withTiming(0.86, { duration: 70 }),
      withSpring(1.12, SPRING),
      withSpring(1, SPRING),
    );
    y.value = withSequence(
      withTiming(-2.5, { duration: 110 }),
      withSpring(0, SPRING),
    );
  }, [focused, scale, y]);

  const anim = useAnimatedStyle(() => ({
    transform: [{ translateY: y.value }, { scale: scale.value }],
  }));

  return (
    <Animated.View style={anim}>
      <Svg width={SIZE} height={SIZE} viewBox="0 0 24 24">
        <Path
          d="M12 2.7 3.2 9.8a1.6 1.6 0 0 0-.6 1.25V19a2.4 2.4 0 0 0 2.4 2.4h14a2.4 2.4 0 0 0 2.4-2.4v-7.95a1.6 1.6 0 0 0-.6-1.25L12 2.7Z"
          fill={fill}
        />
        <Rect x="9.6" y="12.8" width="4.8" height="6.2" rx="2.4" fill={cutout} />
      </Svg>
    </Animated.View>
  );
}

function TeamsIcon({ fill, cutout, focused }) {
  const scale = useSharedValue(1);
  const tilt = useSharedValue(0);

  useEffect(() => {
    if (!focused) return;
    scale.value = withSequence(
      withTiming(0.86, { duration: 70 }),
      withSpring(1.12, SPRING),
      withSpring(1, SPRING),
    );
    tilt.value = withSequence(
      withTiming(-12, { duration: 85 }),
      withSpring(8, SPRING),
      withSpring(0, SPRING),
    );
  }, [focused, scale, tilt]);

  const anim = useAnimatedStyle(() => ({
    transform: [{ rotate: `${tilt.value}deg` }, { scale: scale.value }],
  }));

  return (
    <Animated.View style={anim}>
      <Svg width={SIZE} height={SIZE} viewBox="0 0 24 24">
        <Path
          d="M12 2.4 4.2 5.4a1.4 1.4 0 0 0-.9 1.3v5.1c0 5.1 3.4 8.5 8.1 10.1a1.8 1.8 0 0 0 1.2 0c4.7-1.6 8.1-5 8.1-10.1V6.7a1.4 1.4 0 0 0-.9-1.3L12 2.4Z"
          fill={fill}
        />
        <Path
          d="M13.1 6.7 8.4 12.6h3.1l-.7 4.7 4.8-5.9h-3.1l.6-4.7Z"
          fill={cutout}
        />
      </Svg>
    </Animated.View>
  );
}

function PostsIcon({ fill, cutout, focused }) {
  const scale = useSharedValue(1);
  const spin = useSharedValue(0);

  useEffect(() => {
    if (!focused) return;
    scale.value = withSequence(
      withTiming(0.88, { duration: 70 }),
      withSpring(1.08, SPRING),
      withSpring(1, SPRING),
    );
    spin.value = 0;
    spin.value = withSpring(360, { damping: 14, stiffness: 140, mass: 0.9 });
  }, [focused, scale, spin]);

  const anim = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }, { rotate: `${spin.value}deg` }],
  }));

  return (
    <Animated.View style={anim}>
      <Svg width={SIZE} height={SIZE} viewBox="0 0 24 24">
        <Circle cx="12" cy="12" r="10" fill={fill} />
        <Path
          d="M15.9 8.1 13.7 13.7 8.1 15.9 10.3 10.3 15.9 8.1Z"
          fill={cutout}
        />
        <Circle cx="12" cy="12" r="1.4" fill={fill} />
      </Svg>
    </Animated.View>
  );
}

function SettingsIcon({ fill, cutout, focused }) {
  const scale = useSharedValue(1);
  const turn = useSharedValue(0);

  useEffect(() => {
    if (!focused) return;
    scale.value = withSequence(
      withTiming(0.88, { duration: 70 }),
      withSpring(1.08, SPRING),
      withSpring(1, SPRING),
    );
    turn.value = withSpring(turn.value + 60, { damping: 13, stiffness: 170, mass: 0.8 });
  }, [focused, scale, turn]);

  const anim = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }, { rotate: `${turn.value}deg` }],
  }));

  return (
    <Animated.View style={anim}>
      <Svg width={SIZE} height={SIZE} viewBox="0 0 24 24">
        <Path d={KNOB_PATH} fill={fill} />
        <Rect
          x="11"
          y="4.3"
          width="2"
          height="5.2"
          rx="1"
          fill={cutout}
          transform="rotate(30 12 12)"
        />
      </Svg>
    </Animated.View>
  );
}

export default function AnimatedTabIcon({ name, focused }) {
  const fill = "#0A0A0D";
  const cutout = "#FFFFFF";

  let glyph = null;
  if (name === "index") glyph = <HomeIcon fill={fill} cutout={cutout} focused={focused} />;
  else if (name === "teams") glyph = <TeamsIcon fill={fill} cutout={cutout} focused={focused} />;
  else if (name === "posts") glyph = <PostsIcon fill={fill} cutout={cutout} focused={focused} />;
  else if (name === "settings") glyph = <SettingsIcon fill={fill} cutout={cutout} focused={focused} />;

  return (
    <View style={{ width: SIZE, height: SIZE, alignItems: "center", justifyContent: "center" }}>
      {glyph}
    </View>
  );
}
