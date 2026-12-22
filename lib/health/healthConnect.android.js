import {
  ExerciseType,
  SdkAvailabilityStatus,
  aggregateGroupByPeriod,
  aggregateRecord,
  getGrantedPermissions,
  getSdkStatus,
  initialize,
  openHealthConnectSettings,
  readRecords,
  requestPermission,
} from "react-native-health-connect";

import { addDays, labelFromEnum, startOfDay } from "./shared";

const PERMISSIONS = [
  { accessType: "read", recordType: "Steps" },
  { accessType: "read", recordType: "Distance" },
  { accessType: "read", recordType: "ActiveCaloriesBurned" },
  { accessType: "read", recordType: "HeartRate" },
  { accessType: "read", recordType: "ExerciseSession" },
];

const between = (start, end) => ({
  operator: "between",
  startTime: new Date(start).toISOString(),
  endTime: new Date(end).toISOString(),
});

let initPromise = null;
function ensureInit() {
  if (!initPromise) {
    initPromise = initialize().catch(() => {
      initPromise = null;
      return false;
    });
  }
  return initPromise;
}

async function aggregate(recordType, start, end) {
  await ensureInit();
  try {
    return await aggregateRecord({ recordType, timeRangeFilter: between(start, end) });
  } catch {
    return null;
  }
}

async function readAll(recordType, start, end) {
  await ensureInit();
  const out = [];
  let pageToken;
  try {
    do {
      const res = await readRecords(recordType, {
        timeRangeFilter: between(start, end),
        pageToken,
      });
      out.push(...(res?.records || []));
      pageToken = res?.pageToken || undefined;
    } while (pageToken && out.length < 5000);
  } catch {
    // Missing permission or provider error: return what we have.
  }
  return out;
}

export const providerName = "Health Connect";

export async function checkAvailability() {
  try {
    const status = await getSdkStatus();
    if (status === SdkAvailabilityStatus.SDK_AVAILABLE) return { available: true, reason: null };
    if (status === SdkAvailabilityStatus.SDK_UNAVAILABLE_PROVIDER_UPDATE_REQUIRED) {
      return { available: false, reason: "update_required" };
    }
    return { available: false, reason: "not_installed" };
  } catch {
    return { available: false, reason: "unsupported" };
  }
}

export async function hasPermissions() {
  if (!(await ensureInit())) return false;
  try {
    const granted = await getGrantedPermissions();
    return PERMISSIONS.some((p) =>
      granted.some((g) => g.recordType === p.recordType && g.accessType === "read"),
    );
  } catch {
    return false;
  }
}

export async function requestPermissions() {
  if (!(await ensureInit())) return false;
  try {
    const granted = await requestPermission(PERMISSIONS);
    return Array.isArray(granted) && granted.length > 0;
  } catch {
    return false;
  }
}

export function openSettings() {
  try {
    openHealthConnectSettings();
  } catch {
    // Health Connect missing.
  }
}

export async function getTodaySummary() {
  const start = startOfDay();
  const end = new Date();
  const [steps, dist, cal] = await Promise.all([
    aggregate("Steps", start, end),
    aggregate("Distance", start, end),
    aggregate("ActiveCaloriesBurned", start, end),
  ]);
  return {
    steps: Math.round(steps?.COUNT_TOTAL || 0),
    distanceKm: Math.round((dist?.DISTANCE?.inKilometers || 0) * 100) / 100,
    activeKcal: Math.round(cal?.ACTIVE_CALORIES_TOTAL?.inKilocalories || 0),
  };
}

export async function getDailySteps(days = 7) {
  const start = addDays(startOfDay(), -(days - 1));
  const empty = Array.from({ length: days }, (_, i) => ({ date: addDays(start, i), steps: 0 }));
  await ensureInit();
  try {
    const buckets = await aggregateGroupByPeriod({
      recordType: "Steps",
      timeRangeFilter: between(start, new Date()),
      timeRangeSlicer: { period: "DAYS", length: 1 },
    });
    const byDay = new Map(
      (buckets || []).map((b) => [startOfDay(new Date(b.startTime)).getTime(), b.result?.COUNT_TOTAL || 0]),
    );
    return empty.map((d) => ({ ...d, steps: Math.round(byDay.get(d.date.getTime()) || 0) }));
  } catch {
    return empty;
  }
}

export async function getHeartRate(start, end) {
  const records = await readAll("HeartRate", start, end);
  return records
    .flatMap((r) => r.samples || [])
    .map((s) => ({ time: new Date(s.time), bpm: s.beatsPerMinute }))
    .filter((s) => s.time >= new Date(start) && s.time <= new Date(end))
    .sort((a, b) => a.time - b.time);
}

export async function getSteps(start, end) {
  const res = await aggregate("Steps", start, end);
  return Math.round(res?.COUNT_TOTAL || 0);
}

export async function getActiveKcal(start, end) {
  const res = await aggregate("ActiveCaloriesBurned", start, end);
  return Math.round(res?.ACTIVE_CALORIES_TOTAL?.inKilocalories || 0);
}

export async function getWorkouts(start, end) {
  const sessions = await readAll("ExerciseSession", start, end);
  const list = await Promise.all(
    sessions.map(async (s) => {
      const sStart = new Date(s.startTime);
      const sEnd = new Date(s.endTime);
      const [hr, cal] = await Promise.all([
        aggregate("HeartRate", sStart, sEnd),
        aggregate("ActiveCaloriesBurned", sStart, sEnd),
      ]);
      return {
        id: String(s.metadata?.id || sStart.getTime()),
        type: s.title || labelFromEnum(ExerciseType, s.exerciseType),
        start: sStart,
        end: sEnd,
        durationMin: Math.round((sEnd - sStart) / 60000),
        kcal: cal?.ACTIVE_CALORIES_TOTAL?.inKilocalories
          ? Math.round(cal.ACTIVE_CALORIES_TOTAL.inKilocalories)
          : null,
        avgHr: hr?.BPM_AVG ? Math.round(hr.BPM_AVG) : null,
        maxHr: hr?.BPM_MAX ? Math.round(hr.BPM_MAX) : null,
        source: s.metadata?.dataOrigin || null,
      };
    }),
  );
  return list.sort((a, b) => b.start - a.start);
}
