import { memo } from "react";
import { StyleSheet, View, useWindowDimensions } from "react-native";
import { Image as ExpoImage } from "expo-image";

const FOOTER_ART = require("../assets/images/home-footer-nolimits.webp");
const ART_ASPECT = 864 / 1100;

/**
 * Home footer — bold "THERE IS NO LIMITS" editorial sports poster
 * with transparent background so it blends into both light and dark themes.
 */
function HomeFooterArt() {
  const { width } = useWindowDimensions();
  const artWidth = width - 16;
  const height = Math.round(artWidth / ART_ASPECT);

  return (
    <View pointerEvents="none" style={[styles.wrap, { width, height }]}>
      <ExpoImage
        source={FOOTER_ART}
        style={{ width: artWidth, height }}
        contentFit="contain"
        cachePolicy="memory-disk"
        transition={0}
        accessibilityIgnoresInvertColors
      />
    </View>
  );
}

export default memo(HomeFooterArt);

const styles = StyleSheet.create({
  wrap: {
    // escape the 16px side padding of the content column
    marginHorizontal: -16,
    marginTop: 24,
    marginBottom: -32,
    alignItems: "center",
  },
});
