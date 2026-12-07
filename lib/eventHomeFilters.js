/**
 * Home Events filter model — single source of truth for chip keys,
 * list selection, and badge counts (Luma-style Going / Saved / Past).
 */

export const YOUR_GROUPS_LABEL = "Your groups";
export const JOINED_GROUPS_LABEL = "Joined groups";

export const HOME_EVENT_FILTERS = [
  { key: "yours", label: YOUR_GROUPS_LABEL, showCount: false },
  { key: "groups", label: JOINED_GROUPS_LABEL, showCount: true },
  { key: "going", label: "Going", showCount: true },
  { key: "saved", label: "Saved", showCount: true },
  { key: "past", label: "Past", showCount: true },
];

export const HOME_FILTER_KEYS = HOME_EVENT_FILTERS.map((f) => f.key);

export const isHomeFilterKey = (key) => HOME_FILTER_KEYS.includes(key);

/** Stable string id for an event document. */
export const getEventId = (ev) => {
  if (!ev) return "";
  if (ev._id != null) return String(ev._id);
  if (ev.id != null) return String(ev.id);
  return "";
};

/** Host / “group” key used by Your groups tiles + filter. */
export const getEventHostId = (ev) => {
  const createdBy = ev?.createdBy;
  if (!createdBy) return `event:${getEventId(ev) || ev?.title || "unknown"}`;
  if (typeof createdBy === "object") {
    return String(
      createdBy._id ||
        createdBy.id ||
        createdBy.userId ||
        createdBy.username ||
        createdBy.name ||
        "Host",
    );
  }
  return String(createdBy);
};

export const uniqueEventsById = (list = []) => {
  const seen = new Set();
  const out = [];
  for (const ev of list) {
    const id = getEventId(ev) || `${ev?.title}-${ev?.date}`;
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push(ev);
  }
  return out;
};

/** Cap badge text: 0…10, then 10+. */
export const formatFilterCount = (n) => {
  const count = Math.max(0, Number(n) || 0);
  return count > 10 ? "10+" : String(count);
};

export const getFilterChipLabel = (filterDef, count) => {
  if (!filterDef) return "";
  if (!filterDef.showCount) return filterDef.label;
  return `${filterDef.label} ${formatFilterCount(count)}`;
};

/**
 * Canonical Saved catalog: liked-events API first, then any events
 * already marked likedByMe so hearts stay consistent across lists.
 */
export const buildSavedEventsCatalog = ({
  likedEvents = [],
  candidateEvents = [],
} = {}) => {
  const likedMap = {};
  for (const ev of likedEvents) {
    const id = getEventId(ev);
    if (id) likedMap[id] = true;
  }
  for (const ev of candidateEvents) {
    const id = getEventId(ev);
    if (id && ev?.likedByMe) likedMap[id] = true;
  }

  const out = [];
  const seen = new Set();
  for (const ev of [...likedEvents, ...candidateEvents]) {
    const id = getEventId(ev);
    if (!id || !likedMap[id] || seen.has(id)) continue;
    seen.add(id);
    out.push({ ...ev, likedByMe: true });
  }
  return out;
};

export const savedIdsFromEvents = (savedEvents = []) => {
  const map = {};
  for (const ev of savedEvents) {
    const id = getEventId(ev);
    if (id) map[id] = true;
  }
  return map;
};

/**
 * Optimistic / confirmed update after heart toggle.
 * Returns next savedEvents array (immutable).
 */
export const applySavedToggle = (savedEvents = [], event, liked) => {
  const id = getEventId(event);
  if (!id) return savedEvents;
  const without = (savedEvents || []).filter((e) => getEventId(e) !== id);
  if (!liked) return without;
  const nextEv = event?.likedByMe === true ? event : { ...event, likedByMe: true };
  return [nextEv, ...without];
};

/**
 * Events shown under the active Home filter chip.
 * - yours:  upcoming events you created (optional event/group narrow)
 * - groups: upcoming joined (optional host/group narrow)
 * - going:  upcoming joined
 * - saved:  liked upcoming (from saved catalog only)
 * - past:   ended/cancelled joined
 */
export const selectHomeFilterEvents = ({
  filter = "yours",
  myEvents = [],
  joinedEvents = [],
  savedEvents = [],
  selectedGroupId = null,
  isPastOrInactive,
} = {}) => {
  const isPast =
    typeof isPastOrInactive === "function"
      ? isPastOrInactive
      : () => false;

  const upcomingOwned = (myEvents || []).filter((ev) => !isPast(ev));
  const upcomingJoined = (joinedEvents || []).filter((ev) => !isPast(ev));
  const pastJoined = (joinedEvents || []).filter((ev) => isPast(ev));
  const activeSaved = (savedEvents || []).filter((ev) => !isPast(ev));

  switch (filter) {
    case "yours": {
      if (selectedGroupId) {
        const sid = String(selectedGroupId);
        return upcomingOwned.filter(
          (ev) => getEventId(ev) === sid || getEventHostId(ev) === sid,
        );
      }
      return upcomingOwned;
    }
    case "going":
      return upcomingJoined;
    case "saved":
      return activeSaved;
    case "past":
      return pastJoined;
    case "groups":
    default: {
      if (selectedGroupId) {
        return upcomingJoined.filter((ev) => getEventHostId(ev) === String(selectedGroupId));
      }
      return upcomingJoined;
    }
  }
};

/** Badge counts — always match what each chip’s list would show. */
export const computeHomeFilterCounts = ({
  myEvents = [],
  joinedEvents = [],
  savedEvents = [],
  isPastOrInactive,
} = {}) => {
  const isPast =
    typeof isPastOrInactive === "function"
      ? isPastOrInactive
      : () => false;

  const upcomingOwned = (myEvents || []).filter((ev) => !isPast(ev));
  const upcomingJoined = (joinedEvents || []).filter((ev) => !isPast(ev));
  const pastJoined = (joinedEvents || []).filter((ev) => isPast(ev));
  const activeSaved = (savedEvents || []).filter((ev) => !isPast(ev));

  return {
    yours: upcomingOwned.length,
    groups: upcomingJoined.length,
    going: upcomingJoined.length,
    saved: activeSaved.length,
    past: pastJoined.length,
  };
};

export const HOME_FILTER_EMPTY_COPY = {
  yours: {
    title: "No groups yet",
    body: "Create an event and it’ll show up here under Your groups.",
    cta: "Create event",
  },
  groups: {
    title: "No plans yet? Let's fix that!",
    body: "Explore fresh events and find something exciting to join.",
    cta: "Discover events",
  },
  going: {
    title: "You're not going to anything yet",
    body: "Join an event and it'll show up here.",
    cta: "Discover events",
  },
  saved: {
    title: "No saved events",
    body: "Tap the heart on an event to save it for later.",
    cta: "Discover events",
  },
  past: {
    title: "No past events",
    body: "Events you've been to will land here when they're over.",
    cta: "Discover events",
  },
};
