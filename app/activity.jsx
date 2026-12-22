import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import {
  ActivityIndicator,
  Linking,
  Platform,
  RefreshControl,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import {
  ActivityRing,
  HEALTH_GOALS,
  HeartRateChart,
  StepsBarChart,
} from "@/components/health/HealthCharts";
import { getAppTheme } from "@/constants/appearanceTheme";
import { fonts } from "@/constants/typography";
import { useAppearance } from "@/context/AppearanceContext";
import useHealthActivity from "@/hooks/useHealthActivity";
import { summarizeHeartRate } from "@/lib/health";

const HEADER_BG = "#1E333E";
const ACCENT_GREEN = "#00B665";
const LIME = "#9AEA62";
const KCAL = "#FF8A3D";
const DIST = "#38BDF8";
const HEART = "#F43F5E";

const HEALTH_CONNECT_STORE = "market://details?id=com.google.android.apps.healthdata";
const HEALTH_CONNECT_WEB =
  "https://play.google.com/store/apps/details?id=com.google.android.apps.healthdata";

const SUPPORTED_WATCHES =
  Platform.OS === "ios"
    ? ["Apple Watch", "Garmin", "Fitbit", "Whoop", "Oura"]
    : ["Galaxy Watch", "Pixel Watch", "Fitbit", "Garmin", "Mi Band"];

function formatClock(d) {
  return new Date(d).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
}

function formatWorkoutDate(d) {
  const date = new Date(d);
  const today = new Date();
  const yest = new Date();
  yest.setDate(today.getDate() - 1);
  if (date.toDateString() === today.toDateString()) return `Today, ${formatClock(date)}`;
  if (date.toDateString() === yest.toDateString()) return `Yesterday, ${formatClock(date)}`;
  return `${date.toLocaleDateString("en-US", { day: "numeric", month: "short" })}, ${formatClock(date)}`;
}

function workoutIcon(type = "") {
  const t = type.toLowerCase();
  if (t.includes("badminton") || t.includes("tennis") || t.includes("squash") || t.includes("racquet") || t.includes("pickle"))
    return "tennisball";
  if (t.includes("soccer") || t.includes("football")) return "football";
  if (t.includes("basketball")) return "basketball";
  if (t.includes("run")) return "walk";
  if (t.includes("walk") || t.includes("hik")) return "footsteps";
  if (t.includes("cycl") || t.includes("bik")) return "bicycle";
  if (t.includes("swim")) return "water";
  return "barbell";
}

export default function ActivityScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { isDark } = useAppearance();
  const T = getAppTheme(isDark);
  const health = useHealthActivity({ days: 7, detailed: true });
  const { status, reason, today, dailySteps, workouts, heartToday, refreshing } = health;

  const pageBg = isDark ? T.bg : "#F3F4F6";
  const cardBg = isDark ? "#1C1C1E" : "#FFFFFF";
  const border = isDark ? "#2C2C2E" : "#E5E7EB";
  const textPrimary = isDark ? "#F5F5F7" : "#111827";
  const textMuted = isDark ? "#A1A1AA" : "#6B7280";
  const track = isDark ? "#2C2C2E" : "#EEF0F3";
  const chartW = width - 32 - 36;

  const hr = summarizeHeartRate(heartToday);
  const weekTotal = dailySteps.reduce((a, d) => a + d.steps, 0);
  const weekAvg = dailySteps.length ? Math.round(weekTotal / dailySteps.length) : 0;

  const openStore = () => {
    Linking.openURL(HEALTH_CONNECT_STORE).catch(() => Linking.openURL(HEALTH_CONNECT_WEB));
  };

  const renderGate = () => {
    if (status === "loading") {
      return (
        <View style={S.center}>
          <ActivityIndicator color={ACCENT_GREEN} />
        </View>
      );
    }
    if (status === "unavailable") {
      const needsInstall = reason === "not_installed" || reason === "update_required";
      return (
        <View style={[S.card, { backgroundColor: cardBg, borderColor: border }]}>
          <View style={[S.gateIcon, { backgroundColor: isDark ? "#2A1A1D" : "#FFF1F2" }]}>
            <Ionicons name="alert-circle" size={30} color={HEART} />
          </View>
          <Text style={[S.gateTitle, { color: textPrimary }]}>
            {needsInstall
              ? reason === "update_required"
                ? "Update Health Connect"
                : "Install Health Connect"
              : "Health data isn't available"}
          </Text>
          <Text style={[S.gateBody, { color: textMuted }]}>
            {needsInstall
              ? "Your watch app syncs to Health Connect. PlayFlash reads your steps, heart rate and workouts from there."
              : "This device or app build can't read health data. Use the latest PlayFlash build on a phone paired with your watch."}
          </Text>
          {needsInstall ? (
            <TouchableOpacity style={S.primaryBtn} onPress={openStore} activeOpacity={0.85}>
              <Ionicons name="logo-google-playstore" size={18} color="#0B1A12" />
              <Text style={S.primaryBtnText}>
                {reason === "update_required" ? "Update on Play Store" : "Get Health Connect"}
              </Text>
            </TouchableOpacity>
          ) : null}
        </View>
      );
    }
    return (
      <View style={[S.card, { backgroundColor: cardBg, borderColor: border }]}>
        <View style={[S.gateIcon, { backgroundColor: isDark ? "#14261C" : "#E9F9F0" }]}>
          <Ionicons name="watch" size={32} color={ACCENT_GREEN} />
        </View>
        <Text style={[S.gateTitle, { color: textPrimary }]}>Connect your watch</Text>
        <Text style={[S.gateBody, { color: textMuted }]}>
          PlayFlash reads your activity from {health.providerName}, where your watch app already
          syncs. We only read data; we never write or share it.
        </Text>
        <View style={S.chipsRow}>
          {SUPPORTED_WATCHES.map((w) => (
            <View key={w} style={[S.chip, { backgroundColor: track }]}>
              <Text style={[S.chipText, { color: textPrimary }]}>{w}</Text>
            </View>
          ))}
        </View>
        {[
          ["footsteps", "Steps, distance and calories"],
          ["heart", "Heart rate during your games"],
          ["trophy", "Workouts linked to your court bookings"],
        ].map(([icon, label]) => (
          <View key={label} style={S.bulletRow}>
            <Ionicons name={icon} size={16} color={ACCENT_GREEN} />
            <Text style={[S.bulletText, { color: textPrimary }]}>{label}</Text>
          </View>
        ))}
        <TouchableOpacity style={S.primaryBtn} onPress={health.connect} activeOpacity={0.85}>
          <Ionicons name="link" size={18} color="#0B1A12" />
          <Text style={S.primaryBtnText}>Connect {health.providerName}</Text>
        </TouchableOpacity>
      </View>
    );
  };

  const renderConnected = () => (
    <>
      <View style={[S.card, { backgroundColor: cardBg, borderColor: border }]}>
        <View style={S.cardHead}>
          <Text style={[S.cardTitle, { color: textPrimary }]}>Today</Text>
          <Text style={[S.cardMeta, { color: textMuted }]}>
            {new Date().toLocaleDateString("en-US", { weekday: "long", day: "numeric", month: "short" })}
          </Text>
        </View>
        <View style={S.ringsRow}>
          {[
            {
              key: "steps",
              label: "Steps",
              value: (today?.steps ?? 0).toLocaleString(),
              progress: (today?.steps ?? 0) / HEALTH_GOALS.steps,
              color: ACCENT_GREEN,
              icon: "footsteps",
              goal: `${HEALTH_GOALS.steps.toLocaleString()} goal`,
            },
            {
              key: "kcal",
              label: "Active kcal",
              value: String(today?.activeKcal ?? 0),
              progress: (today?.activeKcal ?? 0) / HEALTH_GOALS.activeKcal,
              color: KCAL,
              icon: "flame",
              goal: `${HEALTH_GOALS.activeKcal} goal`,
            },
            {
              key: "dist",
              label: "Distance",
              value: `${(today?.distanceKm ?? 0).toFixed(1)} km`,
              progress: (today?.distanceKm ?? 0) / HEALTH_GOALS.distanceKm,
              color: DIST,
              icon: "navigate",
              goal: `${HEALTH_GOALS.distanceKm} km goal`,
            },
          ].map((r) => (
            <View key={r.key} style={S.ringCol}>
              <ActivityRing size={88} stroke={9} progress={r.progress} color={r.color} trackColor={track}>
                <Ionicons name={r.icon} size={22} color={r.color} />
              </ActivityRing>
              <Text style={[S.ringValue, { color: textPrimary }]}>{r.value}</Text>
              <Text style={[S.ringLabel, { color: textMuted }]}>{r.label}</Text>
              <Text style={[S.ringGoal, { color: textMuted }]}>{r.goal}</Text>
            </View>
          ))}
        </View>
      </View>

      <View style={[S.card, { backgroundColor: cardBg, borderColor: border }]}>
        <View style={S.cardHead}>
          <Text style={[S.cardTitle, { color: textPrimary }]}>Last 7 days</Text>
          <Text style={[S.cardMeta, { color: textMuted }]}>Avg {weekAvg.toLocaleString()} steps/day</Text>
        </View>
        <StepsBarChart
          data={dailySteps}
          width={chartW}
          color={ACCENT_GREEN}
          mutedColor={isDark ? "#2F4A3A" : "#C9EED9"}
          labelColor={textMuted}
          goal={HEALTH_GOALS.steps}
        />
      </View>

      <View style={[S.card, { backgroundColor: cardBg, borderColor: border }]}>
        <View style={S.cardHead}>
          <View style={S.titleRow}>
            <Ionicons name="heart" size={18} color={HEART} />
            <Text style={[S.cardTitle, { color: textPrimary }]}>Heart rate</Text>
          </View>
          {hr.latestHr ? (
            <Text style={[S.cardMeta, { color: textMuted }]}>
              Latest <Text style={{ color: HEART, fontFamily: fonts.bold }}>{hr.latestHr}</Text> bpm
            </Text>
          ) : null}
        </View>
        {heartToday.length >= 2 ? (
          <>
            <HeartRateChart samples={heartToday} width={chartW} color={HEART} />
            <View style={S.statRow}>
              {[
                ["Min", hr.minHr],
                ["Avg", hr.avgHr],
                ["Max", hr.maxHr],
              ].map(([l, v]) => (
                <View key={l} style={[S.statPill, { backgroundColor: track }]}>
                  <Text style={[S.statLabel, { color: textMuted }]}>{l}</Text>
                  <Text style={[S.statValue, { color: textPrimary }]}>{v ?? "-"}</Text>
                </View>
              ))}
            </View>
          </>
        ) : (
          <Text style={[S.emptyText, { color: textMuted }]}>
            No heart-rate readings today yet. Wear your watch and make sure its app syncs to{" "}
            {health.providerName}.
          </Text>
        )}
      </View>

      <View style={[S.card, { backgroundColor: cardBg, borderColor: border }]}>
        <View style={S.cardHead}>
          <Text style={[S.cardTitle, { color: textPrimary }]}>Recent workouts</Text>
          <Text style={[S.cardMeta, { color: textMuted }]}>Last 14 days</Text>
        </View>
        {workouts.length ? (
          workouts.slice(0, 10).map((w, i) => (
            <View
              key={w.id}
              style={[S.workoutRow, i > 0 && { borderTopWidth: 1, borderTopColor: border }]}
            >
              <View style={[S.workoutIcon, { backgroundColor: isDark ? "#14261C" : "#E9F9F0" }]}>
                <Ionicons name={workoutIcon(w.type)} size={20} color={ACCENT_GREEN} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[S.workoutTitle, { color: textPrimary }]} numberOfLines={1}>
                  {w.type}
                </Text>
                <Text style={[S.workoutMeta, { color: textMuted }]} numberOfLines={1}>
                  {formatWorkoutDate(w.start)} · {w.durationMin} min
                </Text>
              </View>
              <View style={{ alignItems: "flex-end", gap: 2 }}>
                {w.kcal ? (
                  <Text style={[S.workoutStat, { color: KCAL }]}>{w.kcal} kcal</Text>
                ) : null}
                {w.avgHr ? (
                  <Text style={[S.workoutStat, { color: HEART }]}>{w.avgHr} bpm</Text>
                ) : null}
              </View>
            </View>
          ))
        ) : (
          <Text style={[S.emptyText, { color: textMuted }]}>
            No workouts yet. Start a workout on your watch when you play and it will show up here and
            on your court booking.
          </Text>
        )}
      </View>

      <TouchableOpacity onPress={health.openSettings} style={S.linkBtn} activeOpacity={0.7}>
        <Ionicons name="settings-outline" size={16} color={textMuted} />
        <Text style={[S.linkText, { color: textMuted }]}>Manage {health.providerName} permissions</Text>
      </TouchableOpacity>
    </>
  );

  return (
    <View style={[S.root, { backgroundColor: pageBg }]}>
      <StatusBar barStyle="light-content" />
      <View style={[S.header, { paddingTop: insets.top + 8 }]}>
        <View style={S.headerRow}>
          <TouchableOpacity onPress={() => router.back()} style={S.headerBtn} hitSlop={8}>
            <Ionicons name="chevron-back" size={22} color="#FFFFFF" />
          </TouchableOpacity>
          <View style={{ flex: 1 }}>
            <Text style={S.headerTitle}>Activity</Text>
            <Text style={S.headerSub}>
              {status === "connected" ? `Synced from ${health.providerName}` : "Smart watch tracking"}
            </Text>
          </View>
          {status === "connected" ? (
            <TouchableOpacity onPress={health.refresh} style={S.headerBtn} hitSlop={8}>
              {refreshing ? (
                <ActivityIndicator size="small" color={LIME} />
              ) : (
                <Ionicons name="refresh" size={20} color="#FFFFFF" />
              )}
            </TouchableOpacity>
          ) : null}
        </View>
        {status === "connected" ? (
          <View style={S.headerStats}>
            <View>
              <Text style={S.headerBig}>{(today?.steps ?? 0).toLocaleString()}</Text>
              <Text style={S.headerSmall}>steps today</Text>
            </View>
            <View style={S.headerDivider} />
            <View>
              <Text style={S.headerBig}>{weekTotal.toLocaleString()}</Text>
              <Text style={S.headerSmall}>this week</Text>
            </View>
            <View style={S.headerDivider} />
            <View>
              <Text style={[S.headerBig, { color: LIME }]}>{workouts.length}</Text>
              <Text style={S.headerSmall}>workouts</Text>
            </View>
          </View>
        ) : null}
      </View>

      <ScrollView
        contentContainerStyle={[S.scroll, { paddingBottom: insets.bottom + 32 }]}
        refreshControl={
          status === "connected" ? (
            <RefreshControl refreshing={refreshing} onRefresh={health.refresh} tintColor={ACCENT_GREEN} />
          ) : undefined
        }
      >
        {status === "connected" ? renderConnected() : renderGate()}
      </ScrollView>
    </View>
  );
}

const S = StyleSheet.create({
  root: { flex: 1 },
  header: {
    backgroundColor: HEADER_BG,
    paddingHorizontal: 16,
    paddingBottom: 20,
    borderBottomLeftRadius: 28,
    borderBottomRightRadius: 28,
  },
  headerRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  headerBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: "rgba(255,255,255,0.12)",
    alignItems: "center",
    justifyContent: "center",
  },
  headerTitle: { color: "#FFFFFF", fontSize: 22, fontFamily: fonts.oswaldBold, letterSpacing: 0.3 },
  headerSub: { color: "rgba(255,255,255,0.65)", fontSize: 12, fontFamily: fonts.medium },
  headerStats: {
    marginTop: 18,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-around",
  },
  headerBig: { color: "#FFFFFF", fontSize: 22, fontFamily: fonts.oswaldBold, textAlign: "center" },
  headerSmall: { color: "rgba(255,255,255,0.6)", fontSize: 11, fontFamily: fonts.semiBold, textAlign: "center" },
  headerDivider: { width: 1, height: 30, backgroundColor: "rgba(255,255,255,0.15)" },
  scroll: { padding: 16, gap: 14 },
  center: { paddingVertical: 60, alignItems: "center" },
  card: { borderRadius: 20, borderWidth: 1, padding: 18 },
  cardHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 14 },
  cardTitle: { fontSize: 16, fontFamily: fonts.bold },
  cardMeta: { fontSize: 12, fontFamily: fonts.medium },
  titleRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  ringsRow: { flexDirection: "row", justifyContent: "space-between" },
  ringCol: { alignItems: "center", flex: 1 },
  ringValue: { marginTop: 10, fontSize: 16, fontFamily: fonts.extraBold },
  ringLabel: { fontSize: 12, fontFamily: fonts.semiBold },
  ringGoal: { fontSize: 10, fontFamily: fonts.regular, marginTop: 2 },
  statRow: { flexDirection: "row", gap: 10, marginTop: 14 },
  statPill: { flex: 1, borderRadius: 12, paddingVertical: 8, alignItems: "center" },
  statLabel: { fontSize: 11, fontFamily: fonts.semiBold },
  statValue: { fontSize: 16, fontFamily: fonts.extraBold },
  emptyText: { fontSize: 13, fontFamily: fonts.regular, lineHeight: 19 },
  workoutRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12 },
  workoutIcon: { width: 42, height: 42, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  workoutTitle: { fontSize: 14, fontFamily: fonts.bold },
  workoutMeta: { fontSize: 12, fontFamily: fonts.regular, marginTop: 2 },
  workoutStat: { fontSize: 12, fontFamily: fonts.bold },
  gateIcon: {
    width: 64,
    height: 64,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
    alignSelf: "center",
    marginBottom: 14,
  },
  gateTitle: { fontSize: 20, fontFamily: fonts.extraBold, textAlign: "center" },
  gateBody: { fontSize: 13, fontFamily: fonts.regular, textAlign: "center", lineHeight: 19, marginTop: 6 },
  chipsRow: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: 6, marginTop: 14 },
  chip: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999 },
  chipText: { fontSize: 11, fontFamily: fonts.semiBold },
  bulletRow: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: 12 },
  bulletText: { fontSize: 13, fontFamily: fonts.semiBold },
  primaryBtn: {
    marginTop: 20,
    backgroundColor: LIME,
    borderRadius: 14,
    paddingVertical: 14,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  primaryBtnText: { color: "#0B1A12", fontSize: 15, fontFamily: fonts.extraBold },
  linkBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingVertical: 8 },
  linkText: { fontSize: 13, fontFamily: fonts.semiBold },
});
