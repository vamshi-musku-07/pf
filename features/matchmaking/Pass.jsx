import { View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { Image } from "expo-image";
import { useAppearance } from "@/context/AppearanceContext";
import { T, ink, lime, row, useMatch } from "./ui";

// Solid stock, reversed ink and a die-cut seam, shared by the rating, fixture and venue passes.
export function useStock() {
  const { isDark } = useAppearance();
  const { theme } = useMatch();
  return {
    dark: isDark,
    stock: isDark ? ink : lime,
    text: isDark ? theme.text : ink,
    accent: isDark ? lime : ink,
    inverse: isDark ? ink : lime,
    hairline: isDark ? "rgba(255,255,255,0.26)" : "rgba(8,17,38,0.27)",
  };
}
export function Seam({ color, background }) {
  const { theme } = useMatch();
  const cut = { width: 16, height: 16, borderRadius: 8, backgroundColor: background || theme.surface };
  return (
    <View pointerEvents="none" style={[row, { height: 16, overflow: "hidden" }]}>
      <View style={[cut, { marginLeft: -8 }]} />
      <View style={{ flex: 1, marginHorizontal: 5, overflow: "hidden" }}>
        <Svg width="100%" height={2}>
          <Path d="M0 1H680" stroke={color || theme.border} strokeDasharray={[6, 5]} />
        </Svg>
      </View>
      <View style={[cut, { marginRight: -8 }]} />
    </View>
  );
}
export function VenuePhoto({ source, label, height = 150 }) {
  return (
    <View style={{ height, borderRadius: 17, overflow: "hidden" }}>
      <Image source={source} contentFit="cover" style={{ width: "100%", height: "100%" }} />
      <View
        style={{
          position: "absolute",
          left: 12,
          bottom: 12,
          paddingVertical: 6,
          paddingHorizontal: 11,
          borderRadius: 7,
          backgroundColor: ink,
        }}
      >
        <T color={lime} size={12} face="extraBold">
          {label}
        </T>
      </View>
    </View>
  );
}
