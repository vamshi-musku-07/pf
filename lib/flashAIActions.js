/**
 * Runs UI actions returned by Flash AI. Mirrors the backend `navigate` allowlist; anything
 * unknown or malformed is ignored, so a reply can never open an arbitrary route.
 */
const SCREENS = {
  home: "/(tabs)",
  teams: "/(tabs)/teams",
  invitations: "/(tabs)/invitations",
  create_team: "/(tabs)/CreateTeam",
  posts: "/(tabs)/posts",
  settings: "/(tabs)/settings",
  notifications: "/notifications",
  profile: "/profile",
  bills: "/tricount",
  team: "/team/[teamId]",
  courts: "/courts",
  bookings: "/bookings",
  tournaments: "/tournament",
  events: "/events",
  activity: "/activity",
  trophies: "/trophies",
  help: "/help-center",
};

const TEAM_TABS = new Set(["HOME", "TEAM", "SCHEDULE", "STATS", "MESSAGES", "BILL", "AVAILABILITY", "ASSIGNMENTS"]);
const OBJECT_ID = /^[a-f0-9]{24}$/i;

/** Returns a router target for a navigate action, or null if it isn't allowed. */
export const navigationTarget = (action) => {
  if (action?.type !== "navigate") return null;
  const pathname = SCREENS[action.screen];
  if (!pathname || pathname !== action.pathname) return null;
  const params = {};
  if (action.screen === "team") {
    const teamId = action.params?.teamId;
    if (!OBJECT_ID.test(teamId || "")) return null;
    params.teamId = teamId;
    if (TEAM_TABS.has(action.params?.initialTab)) params.initialTab = action.params.initialTab;
  }
  if (action.screen === "bills" && OBJECT_ID.test(action.params?.groupId || "")) {
    params.groupId = action.params.groupId;
  }
  return { pathname, params };
};

/** Opens the first allowed screen in `actions`. Returns true if it navigated. */
export const runFlashAIActions = (actions, router) => {
  for (const action of actions || []) {
    const target = navigationTarget(action);
    if (target) {
      router.navigate(target);
      return true;
    }
  }
  return false;
};

/** "Open" shortcut for something a confirmed plan just created. */
export const planOpenTarget = (plan) => {
  const outputs = plan?.outputs || {};
  if (plan?.status !== "completed" && plan?.status !== "failed") return null;
  if (OBJECT_ID.test(outputs.teamId || "")) return { label: "Open team", target: { pathname: SCREENS.team, params: { teamId: outputs.teamId } } };
  if (OBJECT_ID.test(outputs.groupId || "")) return { label: "Open group", target: { pathname: SCREENS.bills, params: { groupId: outputs.groupId } } };
  return null;
};
