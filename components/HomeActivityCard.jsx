import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter } from "expo-router";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";

import { ActivityRing, HEALTH_GOALS } from "@/components/health/HealthCharts";
import { fonts } from "@/constants/typography";
import useHealthActivity from "@/hooks/useHealthActivity";

const ACCENT_GREEN = "#00B665";
const LIME = "#9AEA62";
const KCAL = "#FF8A3D";

export default function HomeActivityCard({ isDark }) {
  const router = useRouter();
  const { status, reason, today, providerName } = useHealthActivity({ days: 7 });

  if (status === "loading") return null;
  if (status === "unavailable" && reason === "unsupported") return null;

  const connected = status === "connected";
  const steps = today?.steps ?? 0;
  const kcal = today?.activeKcal ?? 0;
  const km = today?.distanceKm ?? 0;
  const track = "rgba(255,255,255,0.14)";

  return (
    <TouchableOpacity activeOpacity={0.9} onPress={() => router.push("/activity")} style={S.wrap}>
      <LinearGradient
        colors={isDark ? ["#13252E", "#0E1A20"] : ["#1E333E", "#26444F"]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={S.card}
      >
        <View style={S.headRow}>
          <View style={S.titleRow}>
            <View style={S.iconBubble}>
              <Ionicons name="watch" size={16} color={LIME} />
            </View>
            <Text style={S.title}>Activity</Text>
          </View>
          <View style={S.cta}>
            <Text style={S.ctaText}>{connected ? "Details" : "Connect"}</Text>
            <Ionicons name="chevron-forward" size={14} color={LIME} />
          </View>
        </View>

        {connected ? (
          <View style={S.body}>
            <ActivityRing
              size={74}
              stroke={8}
              progress={steps / HEALTH_GOALS.steps}
              color={ACCENT_GREEN}
              trackColor={track}
            >
              <Ionicons name="footsteps" size={20} color={ACCENT_GREEN} />
            </ActivityRing>
            <View style={{ flex: 1 }}>
              <Text style={S.big}>{steps.toLocaleString()}</Text>
              <Text style={S.small}>
                steps · {Math.round((steps / HEALTH_GOALS.steps) * 100)}% of goal
              </Text>
              <View style={S.statsRow}>
                <View style={S.stat}>
                  <Ionicons name="flame" size={13} color={KCAL} />
                  <Text style={S.statText}>{kcal} kcal</Text>
                </View>
                <View style={S.stat}>
                  <Ionicons name="navigate" size={13} color="#38BDF8" />
                  <Text style={S.statText}>{km.toFixed(1)} km</Text>
                </View>
              </View>
            </View>
          </View>
        ) : (
          <Text style={S.pitch}>
            {status === "unavailable"
              ? "Install Health Connect to track steps, heart rate and games from your smart watch."
              : `Connect ${providerName} to track steps, heart rate and games from your smart watch.`}
          </Text>
        )}
      </LinearGradient>
    </TouchableOpacity>
  );
}

const S = StyleSheet.create({
  wrap: { marginHorizontal: 16, marginTop: 18 },
  card: { borderRadius: 20, padding: 16 },
  headRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  titleRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  iconBubble: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: "rgba(154,234,98,0.15)",
    alignItems: "center",
    justifyContent: "center",
  },
  title: { color: "#FFFFFF", fontSize: 16, fontFamily: fonts.bold },
  cta: { flexDirection: "row", alignItems: "center", gap: 2 },
  ctaText: { color: LIME, fontSize: 12, fontFamily: fonts.bold },
  body: { flexDirection: "row", alignItems: "center", gap: 16, marginTop: 14 },
  big: { color: "#FFFFFF", fontSize: 26, fontFamily: fonts.oswaldBold },
  small: { color: "rgba(255,255,255,0.65)", fontSize: 12, fontFamily: fonts.medium },
  statsRow: { flexDirection: "row", gap: 14, marginTop: 8 },
  stat: { flexDirection: "row", alignItems: "center", gap: 4 },
  statText: { color: "#FFFFFF", fontSize: 12, fontFamily: fonts.semiBold },
  pitch: {
    color: "rgba(255,255,255,0.75)",
    fontSize: 13,
    fontFamily: fonts.regular,
    lineHeight: 19,
    marginTop: 10,
  },
});
