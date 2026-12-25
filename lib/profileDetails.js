import { EXTRA_SPORT_OPTIONS, GENDER_OPTIONS, GOAL_OPTIONS, SPORT_OPTIONS } from "@/constants/onboarding";

const GENDER_LABELS = Object.fromEntries(GENDER_OPTIONS.map(({ key, label }) => [key, label]));
const GOAL_LABELS = Object.fromEntries(GOAL_OPTIONS.map(({ key, label }) => [key, label]));
const SPORT_LABELS = Object.fromEntries(
  [...SPORT_OPTIONS, ...EXTRA_SPORT_OPTIONS].map(({ key, label }) => [key, label]),
);

/** Profile fields collected during onboarding; synced from GET /profile into backendUser. */
export const ONBOARDING_PROFILE_FIELDS = [
  "fullname",
  "location",
  "gender",
  "dateOfBirth",
  "onboardingGoals",
  "sportsPlayed",
  "matchmakingPreferences",
  "age",
];

export function ageFromDateOfBirth(dateOfBirth) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateOfBirth || ""));
  if (!match) return null;
  const [, y, m, d] = match.map(Number);
  const today = new Date();
  let age = today.getFullYear() - y;
  if (today.getMonth() + 1 < m || (today.getMonth() + 1 === m && today.getDate() < d)) age -= 1;
  return age >= 0 && age < 130 ? age : null;
}

export function formatDateOfBirth(dateOfBirth) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateOfBirth || ""));
  if (!match) return null;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

export const genderLabel = (key) => (key ? GENDER_LABELS[key] || key : null);
export const goalLabels = (keys) => (Array.isArray(keys) ? keys.map((k) => GOAL_LABELS[k] || k) : []);
export const sportLabels = (keys) => (Array.isArray(keys) ? keys.map((k) => SPORT_LABELS[k] || k) : []);
