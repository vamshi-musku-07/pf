import { Dimensions, Image, Pressable, View } from "react-native";
import Animated, { useAnimatedStyle } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Text from "./PlayText";

const { width: SCREEN_WIDTH } = Dimensions.get("window");
const NAV_WIDTH = Math.min(SCREEN_WIDTH * 0.78, 320);
const NAV_HEIGHT = 58;
const PILL_HEIGHT = 46;
const PILL_WIDTH = (NAV_WIDTH - 16) / 3;
const ICON_SIZE = 26;

const ACTIVE_COLOR = "#FFFFFF";
const INACTIVE_COLOR = "#A1A1AA";

const TABS = [
  {
    id: "home",
    label: "Home",
    icon: require("../../assets/icons/home.png"),
    activeIcon: require("../../assets/icons/home.png") },
  {
    id: "courts",
    label: "Courts",
    icon: require("../../assets/play-nav/nav-play-inactive-v2.png"),
    activeIcon: require("../../assets/play-nav/nav-play-active-v3.png") },
  {
    id: "search",
    label: "Search",
    icon: require("../../assets/play-nav/nav-search-inactive.png"),
    activeIcon: require("../../assets/play-nav/nav-search-active.png") },
];

function NavTab({ tab, isActive, onPress }) {
  return (
    <Pressable
      onPress={onPress}
      className="flex-1 items-center justify-center active:opacity-80"
      style={{ height: NAV_HEIGHT - 4 }}
      accessibilityRole="button"
      accessibilityLabel={tab.label}
      accessibilityState={{ selected: isActive }}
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
          style={{
            width: ICON_SIZE,
            height: ICON_SIZE,
            tintColor: isActive ? ACTIVE_COLOR : INACTIVE_COLOR }}
          resizeMode="contain"
        />
        <Text
          style={{
            color: isActive ? ACTIVE_COLOR : INACTIVE_COLOR,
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

export default function PlayBottomNavBar({
  activeTab,
  onTabChange,
  onHomePress,
  hidden }) {
  const insets = useSafeAreaInsets();
  const hideDistance = NAV_HEIGHT + Math.max(insets.bottom, 14) + 20;
  const barStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: (hidden ? hidden.value : 0) * hideDistance }] }));

  const handlePress = (tabId) => {
    if (tabId === "home") {
      onHomePress?.();
      return;
    }
    onTabChange?.(tabId);
  };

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
            onPress={() => handlePress(tab.id)}
          />
        ))}
      </View>
    </Animated.View>
  );
}
