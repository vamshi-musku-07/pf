import { Platform } from "react-native";

import { EMPTY_TODAY, summarizeHeartRate } from "./shared";

export { summarizeHeartRate } from "./shared";

let provider;
function getProvider() {
  if (provider !== undefined) return provider;
  try {
    if (Platform.OS === "ios") provider = require("./healthkit.ios");
    else if (Platform.OS === "android") provider = require("./healthConnect.android");
    else provider = null;
  } catch {
    // Native module missing (e.g. Expo Go or an old dev build).
    provider = null;
  }
  return provider;
}

export function providerName() {
  return getProvider()?.providerName || (Platform.OS === "ios" ? "Apple Health" : "Health Connect");
}

/** @returns {Promise<{available: boolean, reason: null|"unsupported"|"not_installed"|"update_required"}>} */
export async function isAvailable() {
  const p = getProvider();
  if (!p) return { available: false, reason: "unsupported" };
  return p.checkAvailability();
}

export async function hasPermissions() {
  const p = getProvider();
  return p ? p.hasPermissions() : false;
}

export async function requestPermissions() {
  const p = getProvider();
  return p ? p.requestPermissions() : false;
}

export function openHealthSettings() {
  getProvider()?.openSettings();
}

/** @returns {Promise<{steps: number, distanceKm: number, activeKcal: number}>} */
export async function getTodaySummary() {
  const p = getProvider();
  return p ? p.getTodaySummary() : EMPTY_TODAY;
}

/** @returns {Promise<{date: Date, steps: number}[]>} oldest first */
export async function getDailySteps(days = 7) {
  const p = getProvider();
  return p ? p.getDailySteps(days) : [];
}

/** @returns {Promise<{time: Date, bpm: number}[]>} oldest first */
export async function getHeartRate(start, end) {
  const p = getProvider();
  return p ? p.getHeartRate(start, end) : [];
}

/**
 * @returns {Promise<{id: string, type: string, start: Date, end: Date, durationMin: number,
 *   kcal: number|null, avgHr: number|null, maxHr: number|null, source: string|null}[]>} newest first
 */
export async function getWorkouts(start, end) {
  const p = getProvider();
  return p ? p.getWorkouts(start, end) : [];
}

/** Activity inside a time window (used for a booked game slot). */
export async function getWindowSummary(start, end) {
  const p = getProvider();
  if (!p) return null;
  const [heart, steps, kcal, workouts] = await Promise.all([
    p.getHeartRate(start, end),
    p.getSteps(start, end),
    p.getActiveKcal(start, end),
    p.getWorkouts(start, end),
  ]);
  const workout =
    workouts.find((w) => w.start < new Date(end) && w.end > new Date(start)) || null;
  const hr = summarizeHeartRate(heart);
  return {
    steps,
    kcal: workout?.kcal ?? kcal,
    durationMin: workout?.durationMin ?? Math.round((new Date(end) - new Date(start)) / 60000),
    avgHr: workout?.avgHr ?? hr.avgHr,
    maxHr: workout?.maxHr ?? hr.maxHr,
    latestHr: hr.latestHr,
    heart,
    workout,
  };
}
