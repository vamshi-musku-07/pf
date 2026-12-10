import { memo } from "react";
import { StyleSheet, View, useWindowDimensions } from "react-native";
import { Image as ExpoImage } from "expo-image";

const FOOTER_ART = require("../assets/images/home-footer-padel.png");
const ART_ASPECT = 819 / 979;

/** Extra scroll padding under the Home content (floating tab bar zone). */
const SCROLL_BOTTOM_PAD = 150;

/**
 * Home footer — full-bleed padel illustration (transparent sky) that sits at the
 * very bottom of the page and slides under the floating tab bar.
 */
function HomeFooterArt() {
  const { width } = useWindowDimensions();
  const height = Math.round(width / ART_ASPECT);

  return (
    <View
      pointerEvents="none"
      style={[styles.wrap, { width, height, marginBottom: -SCROLL_BOTTOM_PAD }]}
    >
      <ExpoImage
        source={FOOTER_ART}
        style={{ width, height }}
        contentFit="cover"
        contentPosition="bottom"
        cachePolicy="memory-disk"
        transition={0}
      />
    </View>
  );
}

export default memo(HomeFooterArt);

const styles = StyleSheet.create({
  wrap: {
    // escape the 16px side padding of the content column
    marginHorizontal: -16,
    marginTop: 8,
  },
});
