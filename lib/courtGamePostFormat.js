/**
 * Formats a court-booking "Public & Post" entry into readable community post
 * text and parses it back so the Posts feed can render a rich Court Game card.
 *
 * The slot end is stored as an absolute ISO timestamp on an "Ends:" line so a
 * post can be hidden once the game is over, independent of the viewer's
 * time zone. Posts created before that line existed fall back to the
 * human-readable "When:" line.
 */

const ENDS_PREFIX = "Ends:";
const STATUS_PREFIX = "Status:";
const REF_PREFIX = "Ref:";
const META_PREFIXES = [ENDS_PREFIX, STATUS_PREFIX, REF_PREFIX];
export const COURT_GAME_STATUS = { OPEN: "open", FULL: "full", PRIVATE: "private" };
const HIDDEN_STATUSES = new Set([COURT_GAME_STATUS.FULL, COURT_GAME_STATUS.PRIVATE]);
const DAY_MS = 24 * 60 * 60 * 1000;
const MONTHS = {
  jan: 0,
  feb: 1,
  mar: 2,
  apr: 3,
  may: 4,
  jun: 5,
  jul: 6,
  aug: 7,
  sep: 8,
  oct: 9,
  nov: 10,
  dec: 11,
};

export function buildCourtGamePostContent({
  sport = "Court Game",
  venueName = "",
  courtName = "",
  dateDisplay = "",
  timeRange = "",
  playersGoing = 1,
  playersNeeded = 1,
  area = "",
  city = "",
  description = "",
  endsAtMs = null,
  bookingRef = "",
} = {}) {
  const going = Math.max(1, Number(playersGoing) || 1);
  const needed = Math.max(1, Number(playersNeeded) || 1);
  const total = going + needed;
  const venueLine = [venueName, courtName].filter(Boolean).join(" · ");
  const whenLine = [dateDisplay, timeRange].filter(Boolean).join(" · ");
  const locationLine = [area, city].filter(Boolean).join(", ");
  const endsMs = Number(endsAtMs);
  const safeRef = String(bookingRef || "").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 80);

  const lines = [
    `Looking for ${needed} ${needed === 1 ? "player" : "players"} · ${sport}`,
    venueLine ? `Venue: ${venueLine}` : null,
    whenLine ? `When: ${whenLine}` : null,
    `Going: ${going}/${total}`,
    `Players Needed: ${needed}`,
    locationLine ? `Location: ${locationLine}` : null,
    Number.isFinite(endsMs) && endsMs > 0
      ? `${ENDS_PREFIX} ${new Date(endsMs).toISOString()}`
      : null,
    safeRef ? `${REF_PREFIX} ${safeRef}` : null,
  ].filter(Boolean);

  const desc = String(description || "").trim();
  return desc ? `${lines.join("\n")}\n\n${desc}` : lines.join("\n");
}

export function parseCourtGamePostContent(content) {
  const raw = String(content || "").trim();
  if (!raw.startsWith("Looking for ")) return null;

  const [headerBlock, ...rest] = raw.split(/\n\n/);
  const lines = headerBlock.split("\n").map((l) => l.trim());
  const firstMatch = lines[0]?.match(/^Looking for (\d+) players? · (.+)$/i);
  if (!firstMatch) return null;

  const headerNeeded = Number(firstMatch[1]);
  const needed = Number.isFinite(headerNeeded) && headerNeeded >= 0 ? headerNeeded : 1;
  const data = {
    playersNeeded: needed,
    playersGoing: 1,
    totalPlayers: 1 + needed,
    sport: firstMatch[2].trim(),
    venue: "",
    when: "",
    location: "",
    endsAtMs: null,
    bookingRef: "",
    status: COURT_GAME_STATUS.OPEN,
    description: rest.join("\n\n").trim(),
  };

  for (let i = 1; i < lines.length; i += 1) {
    const line = lines[i];
    if (line.startsWith("Venue:")) data.venue = line.slice(6).trim();
    else if (line.startsWith("When:")) data.when = line.slice(5).trim();
    else if (line.startsWith("Going:")) {
      const m = line.slice(6).trim().match(/^(\d+)\s*\/\s*(\d+)$/);
      if (m) {
        data.playersGoing = Number(m[1]) || 1;
        data.totalPlayers = Number(m[2]) || data.playersGoing + data.playersNeeded;
      }
    } else if (line.startsWith("Players Needed:")) {
      const raw = line.slice(15).trim();
      const n = Number(raw);
      if (raw && Number.isFinite(n) && n >= 0) data.playersNeeded = n;
    } else if (line.startsWith("Location:")) data.location = line.slice(9).trim();
    else if (line.startsWith(ENDS_PREFIX)) {
      const ms = Date.parse(line.slice(ENDS_PREFIX.length).trim());
      data.endsAtMs = Number.isFinite(ms) ? ms : null;
    } else if (line.startsWith(STATUS_PREFIX)) {
      const value = line.slice(STATUS_PREFIX.length).trim().toLowerCase();
      if (HIDDEN_STATUSES.has(value)) data.status = value;
    } else if (line.startsWith(REF_PREFIX)) {
      data.bookingRef = line
        .slice(REF_PREFIX.length)
        .trim()
        .replace(/[^A-Za-z0-9_-]/g, "")
        .slice(0, 80);
    }
  }

  if (!data.venue && !data.when) return null;
  return data;
}

/** Removes machine-only lines ("Ends:", "Status:", "Ref:") before showing raw post text. */
export function stripCourtGameMetaLines(content) {
  const raw = String(content || "");
  if (!parseCourtGamePostContent(raw)) return raw;
  return raw
    .split("\n")
    .filter((line) => {
      const t = line.trim();
      return !META_PREFIXES.some((p) => t.startsWith(p));
    })
    .join("\n");
}

/**
 * Updates "Going: x/total", "Players Needed" and the header for a new going count,
 * keeping the total fixed. Returns { content, going, total }; content is unchanged
 * for non court-game text.
 */
export function setCourtGamePostGoing(content, going) {
  const raw = String(content || "");
  const game = parseCourtGamePostContent(raw);
  if (!game) return { content: raw, going: 0, total: 0 };
  const total = Math.max(1, game.totalPlayers);
  const nextGoing = Math.min(total, Math.max(1, Math.round(Number(going) || 1)));
  const needed = total - nextGoing;
  const [headerBlock, ...rest] = raw.split(/\n\n/);
  const lines = headerBlock.split("\n").map((line, i) => {
    const t = line.trim();
    if (i === 0) {
      return `Looking for ${needed} ${needed === 1 ? "player" : "players"} · ${game.sport}`;
    }
    if (t.startsWith("Going:")) return `Going: ${nextGoing}/${total}`;
    if (t.startsWith("Players Needed:")) return `Players Needed: ${needed}`;
    return line;
  });
  return { content: [lines.join("\n"), ...rest].join("\n\n"), going: nextGoing, total };
}

export function getCourtGamePostStatus(content) {
  return parseCourtGamePostContent(content)?.status || COURT_GAME_STATUS.OPEN;
}

/** Returns the content with its "Ref:" (host booking id) line set. Non court-game text is unchanged. */
export function setCourtGamePostRef(content, bookingRef) {
  const raw = String(content || "");
  const safeRef = String(bookingRef || "").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 80);
  if (!safeRef || !parseCourtGamePostContent(raw)) return raw;
  const [headerBlock, ...rest] = raw.split(/\n\n/);
  const lines = headerBlock
    .split("\n")
    .filter((line) => !line.trim().startsWith(REF_PREFIX));
  lines.push(`${REF_PREFIX} ${safeRef}`);
  return [lines.join("\n"), ...rest].join("\n\n");
}

/**
 * Returns the content with its "Status:" line set (or removed for "open").
 * Non court-game content is returned unchanged.
 */
export function setCourtGamePostStatus(content, status) {
  const raw = String(content || "");
  if (!parseCourtGamePostContent(raw)) return raw;
  const [headerBlock, ...rest] = raw.split(/\n\n/);
  const lines = headerBlock
    .split("\n")
    .filter((line) => !line.trim().startsWith(STATUS_PREFIX));
  if (HIDDEN_STATUSES.has(status)) lines.push(`${STATUS_PREFIX} ${status}`);
  return [lines.join("\n"), ...rest].join("\n\n");
}

/** Status a booking's post should have, given the host's Private and Match Full toggles. */
export function courtGameStatusFor({ isPrivate = false, matchFull = false } = {}) {
  if (isPrivate) return COURT_GAME_STATUS.PRIVATE;
  if (matchFull) return COURT_GAME_STATUS.FULL;
  return COURT_GAME_STATUS.OPEN;
}

/** Hidden from the feed while the host has it Private or Match Full; shown again when reopened. */
export function isCourtGamePostClosed(post) {
  return HIDDEN_STATUSES.has(getCourtGamePostStatus(post?.content));
}

/** True when a court-game post should not be listed: slot over, or host closed it. */
export function isCourtGamePostHidden(post, now = Date.now()) {
  return isCourtGamePostClosed(post) || isCourtGamePostExpired(post, now);
}

function parseClockMinutes(text) {
  const m = String(text || "").trim().match(/^(\d{1,2}):(\d{2})\s*([AP])M$/i);
  if (!m) return null;
  const hour12 = Number(m[1]);
  const minute = Number(m[2]);
  if (hour12 < 1 || hour12 > 12 || minute > 59) return null;
  const hour = (hour12 % 12) + (m[3].toUpperCase() === "P" ? 12 : 0);
  return hour * 60 + minute;
}

/**
 * Best-effort slot end for posts without an "Ends:" line, read from
 * "When: 18th Dec, Fri · 7:30 PM - 8:30 PM" in the device's local time.
 * The year comes from when the post was created; a date well before that
 * means the game is in the following year (posted in Dec for a Jan game).
 */
export function inferCourtGameEndMs({ when, createdAt } = {}) {
  const text = String(when || "");
  const dateMatch = text.match(/(\d{1,2})(?:st|nd|rd|th)?\s+([A-Za-z]{3})/);
  const timeMatch = text.match(/(\d{1,2}:\d{2}\s*[AP]M)\s*[-–]\s*(\d{1,2}:\d{2}\s*[AP]M)/i);
  if (!dateMatch || !timeMatch) return null;

  const day = Number(dateMatch[1]);
  const month = MONTHS[dateMatch[2].toLowerCase()];
  const startMin = parseClockMinutes(timeMatch[1]);
  const endMin = parseClockMinutes(timeMatch[2]);
  if (month == null || startMin == null || endMin == null) return null;

  const created = new Date(createdAt);
  if (Number.isNaN(created.getTime())) return null;

  const createdDay = new Date(created.getFullYear(), created.getMonth(), created.getDate());
  let year = created.getFullYear();
  let gameDay = new Date(year, month, day);
  if (gameDay.getTime() < createdDay.getTime() - DAY_MS) {
    year += 1;
    gameDay = new Date(year, month, day);
  }
  if (gameDay.getMonth() !== month || gameDay.getDate() !== day) return null;

  const end = new Date(year, month, day, 0, 0, 0, 0);
  end.setMinutes(endMin);
  if (endMin <= startMin) end.setDate(end.getDate() + 1);
  return end.getTime();
}

/** End of the booked slot for a court-game post, or null if not a court game / unknown. */
export function getCourtGamePostEndMs(post) {
  const game = parseCourtGamePostContent(post?.content);
  if (!game) return null;
  if (Number.isFinite(game.endsAtMs)) return game.endsAtMs;
  return inferCourtGameEndMs({ when: game.when, createdAt: post?.createdAt });
}

export function isCourtGamePostExpired(post, now = Date.now()) {
  const end = getCourtGamePostEndMs(post);
  return end != null && now >= end;
}

export function filterExpiredCourtGamePosts(posts, now = Date.now()) {
  if (!Array.isArray(posts)) return [];
  return posts.filter((p) => !isCourtGamePostExpired(p, now));
}

/** Feed filter: drops court games whose slot is over or that the host closed. */
export function filterVisibleCourtGamePosts(posts, now = Date.now()) {
  if (!Array.isArray(posts)) return [];
  return posts.filter((p) => !isCourtGamePostHidden(p, now));
}

/** Milliseconds until the next listed court game ends, or null if none is pending. */
export function msUntilNextCourtGameExpiry(posts, now = Date.now()) {
  let next = null;
  for (const p of posts || []) {
    const end = getCourtGamePostEndMs(p);
    if (end == null || end <= now) continue;
    const wait = end - now;
    if (next == null || wait < next) next = wait;
  }
  return next;
}
