import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View, useWindowDimensions } from "react-native";

import { HeartRateChart } from "@/components/health/HealthCharts";
import { playMoment, playSlotPhase } from "@/components/courts/playTicketTime";
import { fonts } from "@/constants/typography";
import { getWindowSummary, hasPermissions, isAvailable, providerName } from "@/lib/health";
import { isHealthDisabled, readGameStats, writeGameStats } from "@/lib/healthActivityCache";

const ACCENT_GREEN = "#00B665";
const HEART = "#F43F5E";
const KCAL = "#FF8A3D";
const LIVE_POLL_MS = 10000;

export default function GameStatsCard({ booking, bookingId, isDark, cardBg, cardBorder, textPrimary, textMuted }) {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const [connection, setConnection] = useState("checking");
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(false);
  const [phase, setPhase] = useState(() => playSlotPhase(booking));
  const timer = useRef(null);

  const startMs = playMoment(booking, booking?.startMin, { field: "start" });
  const endMs = playMoment(booking, booking?.endMin, { field: "end" });

  useEffect(() => {
    let alive = true;
    (async () => {
      const cached = await readGameStats(bookingId);
      if (alive && cached) setStats(cached);
      const avail = await isAvailable();
      if (!avail.available) {
        if (alive) setConnection(avail.reason === "unsupported" ? "unsupported" : "disconnected");
        return;
      }
      const ok = !(await isHealthDisabled()) && (await hasPermissions());
      if (alive) setConnection(ok ? "connected" : "disconnected");
    })();
    return () => {
      alive = false;
    };
  }, [bookingId]);

  const load = useCallback(async () => {
    if (!startMs || !endMs) return;
    const nowPhase = playSlotPhase(booking);
    setPhase(nowPhase);
    if (nowPhase === "upcoming") return;
    const windowEnd = nowPhase === "active" ? new Date() : new Date(endMs);
    setLoading(true);
    try {
      const summary = await getWindowSummary(new Date(startMs), windowEnd);
      if (!summary) return;
      const next = { ...summary, phase: nowPhase, updatedAt: new Date() };
      setStats(next);
      if (nowPhase === "completed") writeGameStats(bookingId, next);
    } finally {
      setLoading(false);
    }
  }, [booking, bookingId, startMs, endMs]);

  useEffect(() => {
    if (connection !== "connected") return undefined;
    load();
    const tick = () => {
      const p = playSlotPhase(booking);
      setPhase(p);
      if (p === "active") load();
    };
    timer.current = setInterval(tick, LIVE_POLL_MS);
    return () => clearInterval(timer.current);
  }, [connection, load, booking]);

  if (connection === "checking" || connection === "unsupported") return null;

  const isLive = phase === "active";
  const track = isDark ? "#2C2C2E" : "#F3F4F6";

  const header = (
    <View style={S.head}>
      <View style={S.titleRow}>
        <View style={[S.iconWrap, { backgroundColor: isDark ? "#2A1A1D" : "#FFF1F2" }]}>
          <Ionicons name="pulse" size={20} color={HEART} />
        </View>
        <View>
          <Text style={[S.title, { color: textPrimary }]}>Game Stats</Text>
          <Text style={[S.sub, { color: textMuted }]}>From your smart watch</Text>
        </View>
      </View>
      {isLive && connection === "connected" ? (
        <View style={S.livePill}>
          <View style={S.liveDot} />
          <Text style={S.liveText}>LIVE</Text>
        </View>
      ) : null}
    </View>
  );

  if (connection === "disconnected") {
    return (
      <View style={[S.card, { backgroundColor: cardBg, borderColor: cardBorder }]}>
        {header}
        <Text style={[S.body, { color: textMuted }]}>
          Connect {providerName()} to see your heart rate, calories and steps for this game.
        </Text>
        <TouchableOpacity style={S.connectBtn} onPress={() => router.push("/activity")} activeOpacity={0.85}>
          <Ionicons name="watch" size={16} color="#FFFFFF" />
          <Text style={S.connectText}>Connect watch</Text>
        </TouchableOpacity>
      </View>
    );
  }

  if (phase === "upcoming") {
    return (
      <View style={[S.card, { backgroundColor: cardBg, borderColor: cardBorder }]}>
        {header}
        <Text style={[S.body, { color: textMuted }]}>
          Watch connected. Start a workout on your watch when you play; stats will appear here once
          your slot starts.
        </Text>
      </View>
    );
  }

  const hasData = stats && (stats.avgHr || stats.steps || stats.kcal);
  const tiles = [
    {
      key: "hr",
      icon: "heart",
      color: HEART,
      label: isLive ? "Now" : "Avg HR",
      value: isLive ? stats?.latestHr : stats?.avgHr,
      unit: "bpm",
    },
    { key: "max", icon: "trending-up", color: HEART, label: "Max HR", value: stats?.maxHr, unit: "bpm" },
    { key: "kcal", icon: "flame", color: KCAL, label: "Calories", value: stats?.kcal, unit: "kcal" },
    { key: "steps", icon: "footsteps", color: ACCENT_GREEN, label: "Steps", value: stats?.steps, unit: "" },
  ];

  return (
    <View style={[S.card, { backgroundColor: cardBg, borderColor: cardBorder }]}>
      {header}
      {loading && !stats ? (
        <ActivityIndicator color={ACCENT_GREEN} style={{ marginVertical: 16 }} />
      ) : hasData ? (
        <>
          <View style={S.grid}>
            {tiles.map((t) => (
              <View key={t.key} style={[S.tile, { backgroundColor: track }]}>
                <Ionicons name={t.icon} size={16} color={t.color} />
                <Text style={[S.tileValue, { color: textPrimary }]}>
                  {t.value ? Number(t.value).toLocaleString() : "-"}
                  {t.value && t.unit ? <Text style={[S.tileUnit, { color: textMuted }]}> {t.unit}</Text> : null}
                </Text>
                <Text style={[S.tileLabel, { color: textMuted }]}>{t.label}</Text>
              </View>
            ))}
          </View>
          {stats?.heart?.length >= 2 ? (
            <View style={{ marginTop: 14 }}>
              <HeartRateChart samples={stats.heart} width={width - 28 - 30} height={90} color={HEART} />
            </View>
          ) : null}
          <Text style={[S.foot, { color: textMuted }]}>
            {stats?.workout
              ? `${stats.workout.type} workout · ${stats.workout.durationMin} min`
              : `${stats?.durationMin ?? 0} min slot`}
            {isLive ? " · updates every 10s" : ""}
          </Text>
        </>
      ) : (
        <Text style={[S.body, { color: textMuted }]}>
          {isLive
            ? "Waiting for readings from your watch. Watches sync in batches, so data can take a minute to appear."
            : "No watch data was recorded during this slot."}
        </Text>
      )}
    </View>
  );
}

const S = StyleSheet.create({
  card: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 15,
    shadowColor: "#0F172A",
    shadowOpacity: 0.06,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 2,
  },
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  titleRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  iconWrap: { width: 42, height: 42, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  title: { fontSize: 18, fontFamily: fonts.oswaldBold, letterSpacing: 0.2 },
  sub: { fontSize: 12, fontFamily: fonts.regular },
  livePill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: "rgba(244,63,94,0.12)",
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  liveDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: HEART },
  liveText: { color: HEART, fontSize: 11, fontFamily: fonts.extraBold, letterSpacing: 0.8 },
  body: { fontSize: 13, fontFamily: fonts.regular, lineHeight: 19, marginTop: 12 },
  connectBtn: {
    marginTop: 14,
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: ACCENT_GREEN,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  connectText: { color: "#FFFFFF", fontSize: 13, fontFamily: fonts.bold },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 10, marginTop: 14 },
  tile: { width: "47.5%", flexGrow: 1, borderRadius: 14, padding: 12, gap: 4 },
  tileValue: { fontSize: 20, fontFamily: fonts.extraBold },
  tileUnit: { fontSize: 12, fontFamily: fonts.semiBold },
  tileLabel: { fontSize: 12, fontFamily: fonts.semiBold },
  foot: { fontSize: 11, fontFamily: fonts.medium, marginTop: 12 },
});
