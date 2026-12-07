/**
 * Build a unique people list from events the user hosts or joined —
 * Meetup-style "people you've met through events" for DM compose.
 */
export function buildEventDmContacts({
  events = [],
  userProfiles = {},
  currentUserId,
} = {}) {
  const me = String(currentUserId || "");
  const byId = new Map();

  const upsert = (rawId, fallbackName = "", fallbackAvatar = "", eventId = null) => {
    const userId = String(rawId || "").trim();
    if (!userId || userId === me) return;
    const profile = userProfiles[userId] || {};
    const name =
      profile.username ||
      profile.name ||
      profile.displayName ||
      fallbackName ||
      (userId.includes("@") ? userId.split("@")[0] : userId);
    const avatar = profile.profilePicture || profile.avatar || fallbackAvatar || null;
    const existing = byId.get(userId);
    if (existing) {
      if (!existing.avatar && avatar) existing.avatar = avatar;
      if (eventId && !existing.contextEventId) existing.contextEventId = eventId;
      return;
    }
    byId.set(userId, {
      userId,
      name: String(name || "Member").trim() || "Member",
      avatar,
      contextEventId: eventId || null,
    });
  };

  const creatorId = (ev) => {
    const c = ev?.createdBy;
    if (!c) return "";
    if (typeof c === "string") return c;
    return c.userId || c._id || c.id || "";
  };

  (events || []).forEach((ev) => {
    const eventId = ev?._id || ev?.id || null;
    const hostId = creatorId(ev);
    if (hostId) {
      upsert(hostId, ev?.creatorName || "", "", eventId);
    }

    const participants = ev?.participants || ev?.attendees || [];
    (participants || []).forEach((p) => {
      if (!p) return;
      if (typeof p === "string") {
        upsert(p, "", "", eventId);
        return;
      }
      const pid = p.userId || p._id || p.id || "";
      const pname = p.name || p.username || p.displayName || "";
      const pavatar = p.profilePicture || p.avatar || "";
      upsert(pid, pname, pavatar, eventId);
    });
  });

  return Array.from(byId.values()).sort((a, b) =>
    String(a.name).localeCompare(String(b.name), undefined, { sensitivity: "base" })
  );
}
