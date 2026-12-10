/**
 * Back navigation — returns to Home or Profile based on backTo param.
 * Use backTo: "home" | "profile" when pushing a screen.
 *
 * Valid tab routes in this app:
 *   Home    → /(tabs)           (NOT /(tabs)/index — that is unmatched)
 *   Profile → /(tabs)/settings
 *
 * Animation contract (same as iOS / Android system apps):
 *   push  → slide in from the right  (───▶)
 *   back  → slide out to the right   (◀───)  via stack pop / dismissTo
 * Never use router.replace() for a normal Back affordance — replace
 * reuses the push animation and feels like opening a new page.
 */

export const HOME_BACK_TO = "/(tabs)";
export const SETTINGS_BACK_TO = "/(tabs)/settings";

/** Pass as params.backTo when opening from the home tab */
export const BACK_TO_HOME = "home";
/** Pass as params.backTo when opening from profile / settings */
export const BACK_TO_PROFILE = "profile";

export const getBackToParam = (params) => {
  const value = params?.backTo;
  if (typeof value === "string" && value.length > 0) return value;
  if (Array.isArray(value)) {
    const first = value.find((item) => typeof item === "string" && item.length > 0);
    return first || "";
  }
  return "";
};

export const resolveBackTarget = (backTo, fallback = BACK_TO_HOME) => {
  const raw =
    (typeof backTo === "string" && backTo.length > 0 ? backTo : "") || fallback;

  if (raw === BACK_TO_PROFILE || raw.includes("settings")) {
    return SETTINGS_BACK_TO;
  }
  if (
    raw === BACK_TO_HOME ||
    raw === HOME_BACK_TO ||
    raw === "/(tabs)" ||
    raw === "/(tabs)/index" ||
    raw.includes("(tabs)/index")
  ) {
    return HOME_BACK_TO;
  }
  return raw;
};

export const isHomeTarget = (backTo) =>
  resolveBackTarget(backTo, BACK_TO_HOME) === HOME_BACK_TO;

export const isProfileTarget = (backTo) =>
  resolveBackTarget(backTo, BACK_TO_PROFILE) === SETTINGS_BACK_TO;

export const getBackLabel = (backTo) => {
  if (isProfileTarget(backTo)) return "Profile";
  if (isHomeTarget(backTo)) return "Home";
  if (backTo?.includes("/teams")) return "Teams";
  if (backTo?.includes("/invitations")) return "Invitations";
  if (backTo?.includes("welcome") || backTo?.includes("(auth)")) return "Back";
  return "Back";
};

/**
 * Leave a feature screen the way production apps do:
 * pop the stack (◀───), don't push/replace Home again (───▶).
 *
 * Order:
 * 1. dismissTo(destination) — pop until that route (correct ← animation)
 * 2. dismiss() / back()     — single pop when history exists
 * 3. replace                — only when there is no stack (deep link / cold open)
 */
export const goBackTo = (router, backTo, fallback = BACK_TO_HOME) => {
  const destination = resolveBackTarget(backTo, fallback);

  if (!router) return;

  // Preferred: pop until the destination is focused (native reverse animation).
  if (typeof router.dismissTo === "function") {
    try {
      router.dismissTo(destination);
      return;
    } catch {
      /* fall through */
    }
  }

  // Closest stack has something above — pop one level.
  if (typeof router.canDismiss === "function" && router.canDismiss()) {
    router.dismiss();
    return;
  }

  if (typeof router.canGoBack === "function" && router.canGoBack()) {
    router.back();
    return;
  }

  // No history (opened via deep link / cold start) — land without stacking again.
  router.replace(destination);
};
