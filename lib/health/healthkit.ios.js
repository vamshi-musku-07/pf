import {
  AuthorizationRequestStatus,
  WorkoutActivityType,
  getRequestStatusForAuthorization,
  isHealthDataAvailable,
  queryQuantitySamples,
  queryStatisticsCollectionForQuantity,
  queryStatisticsForQuantity,
  queryWorkoutSamples,
  requestAuthorization,
} from "@kingstinct/react-native-healthkit";
import { Linking } from "react-native";

import { addDays, labelFromEnum, startOfDay } from "./shared";

const STEPS = "HKQuantityTypeIdentifierStepCount";
const DISTANCE = "HKQuantityTypeIdentifierDistanceWalkingRunning";
const ACTIVE_ENERGY = "HKQuantityTypeIdentifierActiveEnergyBurned";
const HEART_RATE = "HKQuantityTypeIdentifierHeartRate";
const WORKOUT = "HKWorkoutTypeIdentifier";

const READ_TYPES = [STEPS, DISTANCE, ACTIVE_ENERGY, HEART_RATE, WORKOUT];

const dateFilter = (start, end) => ({ filter: { date: { startDate: start, endDate: end } } });

async function sumFor(identifier, unit, start, end) {
  try {
    const res = await queryStatisticsForQuantity(identifier, ["cumulativeSum"], {
      ...dateFilter(start, end),
      unit,
    });
    return res?.sumQuantity?.quantity ?? 0;
  } catch {
    return 0;
  }
}

export const providerName = "Apple Health";

export async function checkAvailability() {
  try {
    return isHealthDataAvailable()
      ? { available: true, reason: null }
      : { available: false, reason: "unsupported" };
  } catch {
    return { available: false, reason: "unsupported" };
  }
}

/** iOS never reveals read denials; "unnecessary" only means the prompt was already shown. */
export async function hasPermissions() {
  try {
    const status = await getRequestStatusForAuthorization({ toRead: READ_TYPES });
    return status === AuthorizationRequestStatus.unnecessary;
  } catch {
    return false;
  }
}

export async function requestPermissions() {
  try {
    await requestAuthorization({ toRead: READ_TYPES });
    return true;
  } catch {
    return false;
  }
}

export function openSettings() {
  Linking.openURL("x-apple-health://").catch(() => Linking.openSettings());
}

export async function getTodaySummary() {
  const start = startOfDay();
  const end = new Date();
  const [steps, meters, kcal] = await Promise.all([
    sumFor(STEPS, "count", start, end),
    sumFor(DISTANCE, "m", start, end),
    sumFor(ACTIVE_ENERGY, "kcal", start, end),
  ]);
  return {
    steps: Math.round(steps),
    distanceKm: Math.round((meters / 1000) * 100) / 100,
    activeKcal: Math.round(kcal),
  };
}

export async function getDailySteps(days = 7) {
  const anchor = startOfDay();
  const start = addDays(anchor, -(days - 1));
  try {
    const buckets = await queryStatisticsCollectionForQuantity(
      STEPS,
      ["cumulativeSum"],
      anchor,
      { day: 1 },
      { ...dateFilter(start, new Date()), unit: "count" },
    );
    const byDay = new Map(
      (buckets || []).map((b) => [startOfDay(b.startDate).getTime(), b.sumQuantity?.quantity ?? 0]),
    );
    return Array.from({ length: days }, (_, i) => {
      const d = addDays(start, i);
      return { date: d, steps: Math.round(byDay.get(d.getTime()) || 0) };
    });
  } catch {
    return Array.from({ length: days }, (_, i) => ({ date: addDays(start, i), steps: 0 }));
  }
}

export async function getHeartRate(start, end) {
  try {
    const samples = await queryQuantitySamples(HEART_RATE, {
      ...dateFilter(start, end),
      limit: 0,
      ascending: true,
      unit: "count/min",
    });
    return (samples || []).map((s) => ({ time: new Date(s.startDate), bpm: s.quantity }));
  } catch {
    return [];
  }
}

export async function getSteps(start, end) {
  return Math.round(await sumFor(STEPS, "count", start, end));
}

export async function getActiveKcal(start, end) {
  return Math.round(await sumFor(ACTIVE_ENERGY, "kcal", start, end));
}

export async function getWorkouts(start, end) {
  let list = [];
  try {
    list = await queryWorkoutSamples({ ...dateFilter(start, end), limit: 50, ascending: false });
  } catch {
    return [];
  }
  return Promise.all(
    (list || []).map(async (w) => {
      let avgHr = null;
      let maxHr = null;
      try {
        const stat = await w.getStatistic(HEART_RATE, "count/min");
        avgHr = stat?.averageQuantity?.quantity ? Math.round(stat.averageQuantity.quantity) : null;
        maxHr = stat?.maximumQuantity?.quantity ? Math.round(stat.maximumQuantity.quantity) : null;
      } catch {
        // Workout has no heart-rate statistic.
      }
      const startDate = new Date(w.startDate);
      const endDate = new Date(w.endDate);
      const durationSec = w.duration?.quantity ?? (endDate - startDate) / 1000;
      return {
        id: String(w.uuid || startDate.getTime()),
        type: labelFromEnum(WorkoutActivityType, w.workoutActivityType),
        start: startDate,
        end: endDate,
        durationMin: Math.round(durationSec / 60),
        kcal: w.totalEnergyBurned?.quantity ? Math.round(w.totalEnergyBurned.quantity) : null,
        avgHr,
        maxHr,
        source: w.sourceRevision?.source?.name || null,
      };
    }),
  );
}
