import { useEffect } from "react";
import { Dimensions, StyleSheet, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
const SCREEN_W = Dimensions.get("window").width;
const H_PAD = 16;
const GRID_GAP = 10;
const GROUP_CARD_W = (SCREEN_W - H_PAD * 2 - GRID_GAP) / 2;
const EXPLORE_CARD_W = SCREEN_W - H_PAD * 2;

const BONE = "#2A2A2E";
const SHINE = ["transparent", "rgba(255,255,255,0.07)", "rgba(255,255,255,0.16)", "rgba(255,255,255,0.07)", "transparent"];

function Shimmer({ style, children }) {
  const x = useSharedValue(-1);

  useEffect(() => {
    x.value = withRepeat(
      withTiming(1.2, { duration: 1400, easing: Easing.inOut(Easing.quad) }),
      -1,
      false,
    );
  }, [x]);

  const shineStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: x.value * 220 }, { rotate: "12deg" }],
  }));

  return (
    <View style={[{ backgroundColor: BONE, overflow: "hidden" }, style]}>
      {children}
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, shineStyle]}>
        <LinearGradient
          colors={SHINE}
          start={{ x: 0, y: 0.5 }}
          end={{ x: 1, y: 0.5 }}
          style={{ width: 120, height: "160%", marginTop: "-30%" }}
        />
      </Animated.View>
    </View>
  );
}

const Bone = ({ width, height, radius = 8, style }) => (
  <Shimmer
    style={[
      {
        width,
        height,
        borderRadius: radius,
      },
      style,
    ]}
  />
);

/** Home tab — groups grid + event rows (matches Luma skeleton). */
export function HomeSkeleton() {
  return (
    <View style={{ paddingBottom: 24 }}>
      <View style={{ paddingHorizontal: H_PAD, marginTop: 8 }}>
        <Bone width={92} height={14} radius={6} />
      </View>

      <View
        style={{
          paddingHorizontal: H_PAD,
          marginTop: 12,
          flexDirection: "row",
          flexWrap: "wrap",
          gap: GRID_GAP,
        }}
      >
        {[0, 1, 2, 3].map((i) => (
          <View
            key={i}
            style={{
              width: GROUP_CARD_W,
              flexDirection: "row",
              alignItems: "center",
              gap: 10,
              marginBottom: 6,
            }}
          >
            <Bone width={58} height={58} radius={14} />
            <View style={{ flex: 1, gap: 8 }}>
              <Bone width="90%" height={11} radius={5} />
              <Bone width="55%" height={10} radius={5} />
            </View>
          </View>
        ))}
      </View>

      <View style={{ paddingHorizontal: H_PAD, marginTop: 22, marginBottom: 12 }}>
        <Bone width={78} height={18} radius={6} />
      </View>

      <View style={{ flexDirection: "row", paddingHorizontal: H_PAD, gap: 8, marginBottom: 10 }}>
        {[72, 58, 58, 52].map((w, i) => (
          <Bone key={i} width={w} height={30} radius={999} />
        ))}
      </View>

      {[0, 1, 2].map((i) => (
        <HomeEventRowSkeleton key={i} />
      ))}
    </View>
  );
}

function HomeEventRowSkeleton() {
  return (
    <View
      style={{
        paddingHorizontal: H_PAD,
        paddingVertical: 14,
        borderBottomWidth: 1,
        borderBottomColor: "rgba(255,255,255,0.06)",
      }}
    >
      <View style={{ flexDirection: "row" }}>
        <View style={{ flex: 1, paddingRight: 14, gap: 8 }}>
          <Bone width="92%" height={14} radius={6} />
          <Bone width="70%" height={12} radius={5} />
          <Bone width="48%" height={11} radius={5} />
        </View>
        <Bone width={88} height={64} radius={12} />
      </View>
      <View style={{ flexDirection: "row", alignItems: "center", marginTop: 12, gap: 8 }}>
        <Bone width={20} height={20} radius={10} />
        <Bone width={20} height={20} radius={10} style={{ marginLeft: -10 }} />
        <Bone width={20} height={20} radius={10} style={{ marginLeft: -10 }} />
        <Bone width={54} height={10} radius={5} style={{ marginLeft: 8 }} />
      </View>
    </View>
  );
}

/** Explore tab — large media cards. */
export function ExploreSkeleton({ count = 3 }) {
  return (
    <View style={{ paddingBottom: 40 }}>
      {Array.from({ length: count }).map((_, i) => (
        <View key={i} style={{ marginHorizontal: H_PAD, marginBottom: 22 }}>
          <Bone width={EXPLORE_CARD_W} height={Math.round(EXPLORE_CARD_W * 0.58)} radius={18} />
          <View style={{ marginTop: 12, gap: 8 }}>
            <Bone width="92%" height={14} radius={6} />
            <Bone width="68%" height={12} radius={5} />
            <Bone width="78%" height={11} radius={5} />
            <Bone width="42%" height={10} radius={5} />
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", marginTop: 12, gap: 8 }}>
            <Bone width={20} height={20} radius={10} />
            <Bone width={20} height={20} radius={10} style={{ marginLeft: -10 }} />
            <Bone width={64} height={10} radius={5} style={{ marginLeft: 8 }} />
          </View>
        </View>
      ))}
    </View>
  );
}

/** Messages tab — conversation rows. */
export function MessagesSkeleton({ count = 6, light = false }) {
  const bone = light ? "#E8E8ED" : BONE;
  return (
    <View style={{ paddingTop: 8, paddingBottom: 40 }}>
      {Array.from({ length: count }).map((_, i) => (
        <View
          key={i}
          style={{
            flexDirection: "row",
            alignItems: "center",
            paddingHorizontal: 16,
            paddingVertical: 14,
            gap: 12,
          }}
        >
          <View
            style={{
              width: 52,
              height: 52,
              borderRadius: 26,
              backgroundColor: bone,
            }}
          />
          <View style={{ flex: 1, gap: 8 }}>
            <View
              style={{
                width: `${70 - (i % 3) * 8}%`,
                height: 13,
                borderRadius: 6,
                backgroundColor: bone,
              }}
            />
            <View
              style={{
                width: `${88 - (i % 4) * 6}%`,
                height: 11,
                borderRadius: 5,
                backgroundColor: bone,
              }}
            />
          </View>
        </View>
      ))}
    </View>
  );
}

export { Bone as SkeletonBone, Shimmer as SkeletonShimmer };
