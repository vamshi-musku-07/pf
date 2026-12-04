import { Dimensions, Image, Pressable, View } from "react-native";
import Animated, { useAnimatedStyle } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "./usePlayTheme";
import Text from "./PlayText";

const { width: SCREEN_WIDTH } = Dimensions.get("window");
const NAV_WIDTH = Math.min(SCREEN_WIDTH * 0.55, 240);
const NAV_HEIGHT = 58;
const PILL_HEIGHT = 46;
const PILL_WIDTH = (NAV_WIDTH - 12) / 2;
const ICON_SIZE = 29;

const TABS = [
  {
    id: "play",
    label: "Play",
    icon: require("../../assets/play-nav/nav-play-inactive-v2.png"),
    activeIcon: require("../../assets/play-nav/nav-play-active-v3.png") },
  {
    id: "search",
    label: "Search",
    icon: require("../../assets/play-nav/nav-search-inactive.png"),
    activeIcon: require("../../assets/play-nav/nav-search-active.png") },
];

function NavTab({ tab, isActive, onPress, isDark, colors }) {
  return (
    <Pressable
      onPress={onPress}
      className="flex-1 items-center justify-center active:opacity-80"
      style={{ height: NAV_HEIGHT - 4 }}
    >
      <View
        style={{
          width: PILL_WIDTH,
          height: PILL_HEIGHT,
          alignItems: "center",
          justifyContent: "center" }}
      >
        {isActive ? (
          <View
            style={{
              position: "absolute",
              top: 0,
              left: 0,
              width: PILL_WIDTH,
              height: PILL_HEIGHT,
              borderRadius: PILL_HEIGHT / 2,
              backgroundColor: "#2A2A2A" }}
          />
        ) : null}

        <Image
          source={isActive ? tab.activeIcon : tab.icon}
          style={[
            { width: ICON_SIZE, height: ICON_SIZE },
            tab.id !== "play" && !isActive ? { tintColor: "#A1A1AA" } : null,
            tab.id !== "play" && isActive ? { tintColor: colors.accent } : null,
          ]}
          resizeMode="contain"
        />
        <Text
          style={{
            color: isActive ? colors.accent : "#A1A1AA",
            fontWeight: isActive ? "600" : "500",
            fontSize: 10,
            textAlign: "center" }}
          numberOfLines={1}
        >
          {tab.label}
        </Text>
      </View>
    </Pressable>
  );
}

export default function PlayBottomNavBar({ activeTab, onTabChange, hidden }) {
  const insets = useSafeAreaInsets();
  const { isDark, colors } = useTheme();
  const hideDistance = NAV_HEIGHT + Math.max(insets.bottom, 14) + 20;
  const barStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: (hidden ? hidden.value : 0) * hideDistance }] }));

  return (
    <Animated.View
      pointerEvents="box-none"
      style={[
        {
          position: "absolute",
          left: 0,
          right: 0,
          bottom: 0,
          alignItems: "center",
          paddingBottom: Math.max(insets.bottom, 14) },
        barStyle,
      ]}
    >
      <View
        style={{
          width: NAV_WIDTH,
          height: NAV_HEIGHT,
          paddingHorizontal: 4,
          flexDirection: "row",
          alignItems: "center",
          borderRadius: 999,
          backgroundColor: "#000000",
          borderWidth: 1,
          borderColor: "rgba(255,255,255,0.12)",
          shadowColor: "#000",
          shadowOffset: { width: 0, height: 8 },
          shadowOpacity: 0.45,
          shadowRadius: 16,
          elevation: 12 }}
      >
        {TABS.map((tab) => (
          <NavTab
            key={tab.id}
            tab={tab}
            isActive={activeTab === tab.id}
            onPress={() => onTabChange(tab.id)}
            isDark={isDark}
            colors={colors}
          />
        ))}
      </View>
    </Animated.View>
  );
}
