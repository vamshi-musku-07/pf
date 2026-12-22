export function startOfDay(d = new Date()) {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

export function addDays(d, n) {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
}

/** "HKWorkoutActivityTypeTableTennis" / "TABLE_TENNIS" / "tableTennis" -> "Table Tennis" */
export function humanizeActivityName(raw) {
  if (!raw) return "Workout";
  const s = String(raw)
    .replace(/^HKWorkoutActivityType/, "")
    .replace(/^EXERCISE_TYPE_/, "")
    .replace(/_/g, " ")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .toLowerCase()
    .trim();
  if (!s) return "Workout";
  return s.replace(/\b\w/g, (c) => c.toUpperCase());
}

/** Reverse-lookup an enum-like object ({ NAME: number }) to a readable label. */
export function labelFromEnum(enumObj, value) {
  if (!enumObj || value == null) return "Workout";
  const hit = Object.entries(enumObj).find(([k, v]) => v === value && Number.isNaN(Number(k)));
  return humanizeActivityName(hit ? hit[0] : null);
}

export function summarizeHeartRate(samples) {
  const bpms = (samples || []).map((s) => s.bpm).filter((n) => Number.isFinite(n) && n > 0);
  if (!bpms.length) return { avgHr: null, maxHr: null, minHr: null, latestHr: null };
  const sum = bpms.reduce((a, b) => a + b, 0);
  return {
    avgHr: Math.round(sum / bpms.length),
    maxHr: Math.round(Math.max(...bpms)),
    minHr: Math.round(Math.min(...bpms)),
    latestHr: Math.round(bpms[bpms.length - 1]),
  };
}

export const EMPTY_TODAY = { steps: 0, distanceKm: 0, activeKcal: 0 };
