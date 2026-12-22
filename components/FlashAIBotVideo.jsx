import { useVideoPlayer, VideoView } from "expo-video";
import { View } from "react-native";

const BOT_VIDEO = require("../assets/videos/bot.mp4");

/** Looping, muted Flash AI bot clip in a circle. Decorative: touches pass through to the parent. */
export default function FlashAIBotVideo({ size = 56, style }) {
  const player = useVideoPlayer(BOT_VIDEO, (videoPlayer) => {
    videoPlayer.loop = true;
    videoPlayer.muted = true;
    videoPlayer.audioMixingMode = "mixWithOthers";
    videoPlayer.play();
  });

  return (
    <View
      pointerEvents="none"
      style={[{ width: size, height: size, borderRadius: size / 2, overflow: "hidden", backgroundColor: "#111111" }, style]}
    >
      <VideoView
        player={player}
        style={{ width: size, height: size }}
        contentFit="cover"
        nativeControls={false}
        surfaceType="textureView"
        allowsPictureInPicture={false}
      />
    </View>
  );
}
