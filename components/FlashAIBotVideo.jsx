import { Image } from "expo-image";
import { View } from "react-native";

const BOT_GIF = require("../assets/videos/bot.gif");

/** Looping Flash AI bot animation in a circle. Decorative: touches pass through to the parent. */
export default function FlashAIBotVideo({ size = 56, style }) {
  return (
    <View
      pointerEvents="none"
      style={[{ width: size, height: size, borderRadius: size / 2, overflow: "hidden", backgroundColor: "#111111" }, style]}
    >
      <Image
        source={BOT_GIF}
        style={{ width: size, height: size }}
        contentFit="cover"
        accessible={false}
      />
    </View>
  );
}
