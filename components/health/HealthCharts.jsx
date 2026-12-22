import { StyleSheet, Text, View } from "react-native";
import Svg, { Circle, Defs, LinearGradient, Path, Rect, Stop } from "react-native-svg";

import { fonts } from "@/constants/typography";

export const HEALTH_GOALS = { steps: 10000, activeKcal: 500, distanceKm: 5 };

export function ActivityRing({ size = 84, stroke = 9, progress = 0, color, trackColor, children }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const p = Math.max(0, Math.min(1, progress || 0));
  return (
    <View style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }}>
      <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={trackColor} strokeWidth={stroke} fill="none" />
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={color}
          strokeWidth={stroke}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={`${c} ${c}`}
          strokeDashoffset={c * (1 - p)}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </Svg>
      {children}
    </View>
  );
}

export function StepsBarChart({ data = [], width, height = 140, color, mutedColor, labelColor, goal }) {
  const max = Math.max(goal || 0, ...data.map((d) => d.steps), 1);
  const gap = 10;
  const barW = data.length ? (width - gap * (data.length - 1)) / data.length : 0;
  const chartH = height - 22;
  const todayKey = new Date().toDateString();
  return (
    <View style={{ width, height }}>
      <Svg width={width} height={chartH}>
        {goal ? (
          <Rect x={0} y={chartH - (goal / max) * chartH} width={width} height={1} fill={mutedColor} />
        ) : null}
        {data.map((d, i) => {
          const h = Math.max(4, (d.steps / max) * (chartH - 4));
          const isToday = new Date(d.date).toDateString() === todayKey;
          return (
            <Rect
              key={i}
              x={i * (barW + gap)}
              y={chartH - h}
              width={barW}
              height={h}
              rx={Math.min(8, barW / 2)}
              fill={isToday ? color : mutedColor}
            />
          );
        })}
      </Svg>
      <View style={S.barLabels}>
        {data.map((d, i) => (
          <Text key={i} style={[S.barLabel, { width: barW, color: labelColor }]}>
            {new Date(d.date).toLocaleDateString("en-US", { weekday: "narrow" })}
          </Text>
        ))}
      </View>
    </View>
  );
}

export function HeartRateChart({ samples = [], width, height = 120, color }) {
  if (samples.length < 2) return null;
  const t0 = new Date(samples[0].time).getTime();
  const t1 = new Date(samples[samples.length - 1].time).getTime();
  const span = Math.max(1, t1 - t0);
  const bpms = samples.map((s) => s.bpm);
  const lo = Math.min(...bpms) - 5;
  const hi = Math.max(...bpms) + 5;
  const range = Math.max(1, hi - lo);
  const pts = samples.map((s) => [
    ((new Date(s.time).getTime() - t0) / span) * width,
    height - ((s.bpm - lo) / range) * height,
  ]);
  const line = pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  const area = `${line} L${width},${height} L0,${height} Z`;
  return (
    <Svg width={width} height={height}>
      <Defs>
        <LinearGradient id="hrFill" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={color} stopOpacity="0.35" />
          <Stop offset="1" stopColor={color} stopOpacity="0" />
        </LinearGradient>
      </Defs>
      <Path d={area} fill="url(#hrFill)" />
      <Path d={line} stroke={color} strokeWidth={2} fill="none" strokeLinejoin="round" />
    </Svg>
  );
}

const S = StyleSheet.create({
  barLabels: { flexDirection: "row", justifyContent: "space-between", marginTop: 6 },
  barLabel: { fontSize: 11, fontFamily: fonts.semiBold, textAlign: "center" },
});
