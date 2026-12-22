/**
 * Join requests for a public court game are comments on its feed post:
 * "Join Request · Badminton · Skill: Amateur — I'd like to join this game!".
 * The host reads them in Manage → Requests and replies to accept or decline.
 */

const JOIN_REQUEST_RE = /^Join Request\s*·\s*(.+?)\s*·\s*Skill:\s*([^—\n]+?)\s*(?:—|$)/i;
const ACCEPTED_PREFIX = "✅ Accepted";
const DECLINED_PREFIX = "Declined";
const RETIRED_PREFIX = "🚪 Retired";
const HOST_RETIRED_PREFIX = "🚫 Retired by host";
const MAX_RETIRE_NOTE = 280;

export function buildJoinRequestComment(sport, skillLevel) {
  return `Join Request · ${sport || "Game"} · Skill: ${skillLevel || "Not set"} — I'd like to join this game!`;
}

export function parseJoinRequestComment(content) {
  const m = String(content || "").trim().match(JOIN_REQUEST_RE);
  if (!m) return null;
  return { sport: m[1].trim(), skill: m[2].trim() };
}

export function buildJoinDecisionReply(name, accepted) {
  const who = String(name || "").trim() || "player";
  return accepted
    ? `${ACCEPTED_PREFIX} — welcome to the game, ${who}! See you on court.`
    : `${DECLINED_PREFIX} — sorry ${who}, this game can't take you right now.`;
}

/** Host's decision recorded as a reply on the request, if any: "accepted" | "declined" | null. */
export function joinDecisionFromReplies(replies, hostId) {
  const host = String(hostId || "");
  let decision = null;
  for (const r of replies || []) {
    if (host && String(r?.authorId || "") !== host) continue;
    const text = String(r?.content || "").trim();
    if (text.startsWith(ACCEPTED_PREFIX)) decision = "accepted";
    else if (text.startsWith(DECLINED_PREFIX)) decision = "declined";
  }
  return decision;
}

/** Reply a joined player posts on their own request when they leave the game. */
export function buildRetireReply(note) {
  const clean = String(note || "").replace(/\s+/g, " ").trim().slice(0, MAX_RETIRE_NOTE);
  return clean ? `${RETIRED_PREFIX} — ${clean}` : RETIRED_PREFIX;
}

export function parseRetireReply(content) {
  const text = String(content || "").trim();
  if (!text.startsWith(RETIRED_PREFIX)) return null;
  const note = text.slice(RETIRED_PREFIX.length).replace(/^\s*—\s*/, "").trim();
  return { note };
}

/** Latest retirement the requester posted on their own request: { note, createdAt } | null. */
export function retireFromReplies(replies, requesterId) {
  const requester = String(requesterId || "");
  let latest = null;
  let latestMs = -1;
  for (const r of replies || []) {
    if (requester && String(r?.authorId || "") !== requester) continue;
    const parsed = parseRetireReply(r?.content);
    if (!parsed) continue;
    const ms = Date.parse(r?.createdAt || "") || 0;
    if (ms >= latestMs) {
      latestMs = ms;
      latest = { note: parsed.note, createdAt: r?.createdAt || null };
    }
  }
  return latest;
}

/** Reply the host posts on a player's request when retiring them from the game. */
export function buildHostRetireReply(note) {
  const clean = String(note || "").replace(/\s+/g, " ").trim().slice(0, MAX_RETIRE_NOTE);
  return clean ? `${HOST_RETIRED_PREFIX} — ${clean}` : HOST_RETIRED_PREFIX;
}

export function parseHostRetireReply(content) {
  const text = String(content || "").trim();
  if (!text.startsWith(HOST_RETIRED_PREFIX)) return null;
  const note = text.slice(HOST_RETIRED_PREFIX.length).replace(/^\s*—\s*/, "").trim();
  return { note };
}

/**
 * Active host retirement on a request: { note, createdAt } | null.
 * If the host later posts a fresh accept reply (Add Back), this returns null.
 */
export function hostRetireFromReplies(replies, hostId) {
  const host = String(hostId || "");
  let active = null;
  let latestMs = -1;
  for (const r of replies || []) {
    if (host && String(r?.authorId || "") !== host) continue;
    const text = String(r?.content || "").trim();
    const parsed = parseHostRetireReply(text);
    const isAccept = text.startsWith(ACCEPTED_PREFIX);
    if (!parsed && !isAccept) continue;
    const ms = Date.parse(r?.createdAt || "") || 0;
    if (ms >= latestMs) {
      latestMs = ms;
      active = parsed ? { note: parsed.note, createdAt: r?.createdAt || null } : null;
    }
  }
  return active;
}

/**
 * Turns a post's comment list into join requests, one per player (their latest
 * request wins). Skips the host's own comments. Each item carries `decision`
 * from the host's reply, or from `localDecisions[commentId]` when the reply
 * hasn't synced yet.
 */
export function extractJoinRequests(comments, { hostId = "", localDecisions = {} } = {}) {
  const host = String(hostId || "");
  const byPlayer = new Map();

  for (const c of comments || []) {
    const parsed = parseJoinRequestComment(c?.content);
    if (!parsed) continue;
    const authorId = String(c?.authorId || "");
    if (host && authorId === host) continue;

    const id = String(c?._id || c?.id || "");
    if (!id) continue;
    const key = authorId || `comment:${id}`;
    const createdMs = Date.parse(c?.createdAt || "") || 0;
    const prev = byPlayer.get(key);
    if (prev && prev.createdMs >= createdMs) continue;

    byPlayer.set(key, {
      id,
      authorId,
      name: String(c?.authorName || "").trim() || "Player",
      avatar: String(c?.authorAvatar || ""),
      skill: parsed.skill,
      createdAt: c?.createdAt || null,
      createdMs,
      decision: joinDecisionFromReplies(c?.replies, host) || localDecisions[id] || null,
      retired: authorId ? retireFromReplies(c?.replies, authorId) : null,
      hostRetired: hostRetireFromReplies(c?.replies, host),
    });
  }

  return [...byPlayer.values()].sort((a, b) => b.createdMs - a.createdMs);
}

export function formatRequestAgo(createdAt, now = Date.now()) {
  const ms = Date.parse(createdAt || "");
  if (!Number.isFinite(ms)) return "";
  const mins = Math.max(0, Math.floor((now - ms) / 60000));
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}
