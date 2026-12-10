import { memo, useCallback } from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Image as ExpoImage } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { BACK_TO_HOME } from "@/lib/navigationBack";
import { fonts } from "@/constants/typography";

const PROMO_IMAGE = require("../assets/images/home-promo-events-glass-3d.png");

/**
 * Home — promo card under Popular courts (glassmorphism 3D art + glass action bar).
 */
function HomeGameDayPromo({ isDark = false }) {
  const router = useRouter();

  const openEvents = useCallback(() => {
    router.push({ pathname: "/events", params: { backTo: BACK_TO_HOME } });
  }, [router]);

  // Deep navy sampled from the first hero card ("Level up your play")
  const gradient = isDark ? ["#070F33", "#0B1C58", "#12308A"] : ["#091644", "#0E2468", "#16349A"];

  return (
    <View style={styles.wrap}>
      <LinearGradient
        colors={gradient}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.card}
      >
        <ExpoImage
          source={PROMO_IMAGE}
          style={styles.art}
          contentFit="contain"
          transition={0}
          cachePolicy="memory-disk"
        />

        <View style={styles.tag}>
          <Ionicons name="sparkles" size={12} color="#FFFFFF" />
          <Text style={styles.tagText}>Events</Text>
        </View>

        <Text style={styles.title}>{"Events Happening\nNear You"}</Text>

        <View style={styles.glassBar}>
          <Text style={styles.barText} numberOfLines={1}>
            Events today
          </Text>
          <TouchableOpacity
            onPress={openEvents}
            activeOpacity={0.88}
            style={styles.cta}
            accessibilityRole="button"
            accessibilityLabel="View events"
          >
            <Text style={styles.ctaText}>View Events</Text>
          </TouchableOpacity>
        </View>
      </LinearGradient>
    </View>
  );
}

export default memo(HomeGameDayPromo);

const styles = StyleSheet.create({
  wrap: {
    marginTop: 10,
    marginBottom: 6,
  },
  card: {
    borderRadius: 24,
    paddingHorizontal: 18,
    paddingTop: 18,
    paddingBottom: 14,
    overflow: "hidden",
    minHeight: 218,
  },
  art: {
    position: "absolute",
    right: 8,
    top: 10,
    width: 160,
    height: 134,
  },
  tag: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: "rgba(255,255,255,0.22)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.35)",
  },
  tagText: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: "#FFFFFF",
  },
  title: {
    marginTop: 14,
    marginBottom: 20,
    fontFamily: fonts.oswaldBold,
    fontSize: 28,
    lineHeight: 36,
    letterSpacing: 0.2,
    color: "#FFFFFF",
    maxWidth: "62%",
  },
  glassBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    padding: 6,
    paddingLeft: 18,
    borderRadius: 999,
    backgroundColor: "rgba(255,255,255,0.88)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.95)",
  },
  barText: {
    flex: 1,
    fontFamily: fonts.semiBold,
    fontSize: 13,
    color: "#1F1F23",
  },
  cta: {
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 999,
    backgroundColor: "#0A0A0A",
  },
  ctaText: {
    fontFamily: fonts.semiBold,
    fontSize: 13,
    color: "#FFFFFF",
  },
});
