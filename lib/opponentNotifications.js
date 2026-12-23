/**
 * Opponent challenge notifications (team-service -> player-service inbox / push).
 * data: { type: "opponent_request" | "opponent_request_accepted" | "opponent_request_declined" | "opponent_request_expired",
 *         requestId, teamId, initialTab: "OPPONENTS", section, box }
 */
const STYLE = {
  opponent_request: { icon: "flash-outline", iconBg: "#ECFCCB", iconColor: "#3F6212" },
  opponent_request_accepted: { icon: "checkmark-circle-outline", iconBg: "#DCFCE7", iconColor: "#166534" },
  opponent_request_declined: { icon: "close-circle-outline", iconBg: "#FEE2E2", iconColor: "#991B1B" },
  opponent_request_expired: { icon: "time-outline", iconBg: "#F3F4F6", iconColor: "#4B5563" },
};

const dataOf = (item) => {
  const raw = item?.data || {};
  const nested = raw.data && typeof raw.data === "object" ? raw.data : {};
  return { ...nested, ...raw };
};

export const isOpponentRequestNotification = (data) => String(data?.type || "").startsWith("opponent_request");

const toRow = (item) => {
  const data = dataOf(item);
  const type = String(data.type || "opponent_request");
  const style = STYLE[type] || STYLE.opponent_request;
  const section = data.section || "requests";
  return {
    id: item.id || `opp_${type}_${data.requestId || item.createdAt || item.title}`,
    type: "opponent_request",
    ...style,
    title: item.title || "Opponent challenge",
    body: item.body || "",
    time: item.createdAt || item.time || null,
    route: "/team/[teamId]",
    params: {
      teamId: String(data.teamId || ""),
      initialTab: "OPPONENTS",
      section: section === "current" ? "find" : section,
      ...(data.box ? { box: String(data.box) } : {}),
    },
  };
};

/** Inbox (server) + locally captured pushes, de-duplicated by request and outcome. */
export const buildOpponentRequestNotifs = (serverItems = [], localItems = []) => {
  const seen = new Set();
  const rows = [];
  for (const item of [...(Array.isArray(serverItems) ? serverItems : []), ...(Array.isArray(localItems) ? localItems : [])]) {
    const data = dataOf(item);
    if (!isOpponentRequestNotification(data) || !data.teamId) continue;
    const key = `${data.type}:${data.requestId || item.title}`;
    if (seen.has(key)) continue;
    seen.add(key);
    rows.push(toRow(item));
  }
  return rows;
};
