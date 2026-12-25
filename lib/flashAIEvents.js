import { getEventByIdAPI, joinEventAPI, markEventNotificationsReadAPI } from "@/services/EventApi";
import { sendDmMessageAPI } from "@/services/EventsDmApi";
import { clearUpcomingCache } from "@/lib/homeUpcomingCache";

/** Look of each event category in the chat cards. */
export const CATEGORY_STYLE = {
  "social event": { emoji: "🎉", tint: "#FFF1E6", ink: "#B45309", label: "Social" },
  music: { emoji: "🎶", tint: "#F3E8FF", ink: "#7E22CE", label: "Music" },
  food: { emoji: "🍜", tint: "#FFF7D6", ink: "#A16207", label: "Food" },
  fitness: { emoji: "💪", tint: "#E7F8EE", ink: "#15803D", label: "Fitness" },
  sports: { emoji: "🏏", tint: "#E6F4FF", ink: "#1D4ED8", label: "Sports" },
  gaming: { emoji: "🎮", tint: "#EEF0FF", ink: "#4338CA", label: "Gaming" },
  tech: { emoji: "💻", tint: "#E8F2F7", ink: "#0E7490", label: "Tech" },
  arts: { emoji: "🎨", tint: "#FFE9F2", ink: "#BE185D", label: "Arts" },
  networking: { emoji: "🤝", tint: "#EDF2F7", ink: "#334155", label: "Networking" },
  outdoor: { emoji: "🌿", tint: "#ECF8E8", ink: "#3F6212", label: "Outdoor" },
  workshop: { emoji: "🛠️", tint: "#F5F0E8", ink: "#78350F", label: "Workshop" },
  "volunteer work": { emoji: "💚", tint: "#E9FBF3", ink: "#047857", label: "Volunteer" },
  fundraiser: { emoji: "🎗️", tint: "#FDECEC", ink: "#B91C1C", label: "Fundraiser" },
  other: { emoji: "✨", tint: "#F2F2EE", ink: "#3F3F46", label: "Event" },
};

export const categoryStyle = (category) => CATEGORY_STYLE[category] || CATEGORY_STYLE.other;

export const distanceLabel = (km) => {
  if (km == null || !Number.isFinite(Number(km))) return null;
  const n = Number(km);
  return n < 1 ? `${Math.round(n * 1000)} m` : `${n < 10 ? n.toFixed(1) : Math.round(n)} km`;
};

const startDate = (event) => {
  if (event?.startsAt) {
    const d = new Date(event.startsAt);
    if (!Number.isNaN(d.getTime())) return d;
  }
  if (event?.date) {
    const [y, m, d] = String(event.date).slice(0, 10).split("-").map(Number);
    const [hh, mm] = String(event.time || "00:00").split(":").map(Number);
    const local = new Date(y, (m || 1) - 1, d || 1, hh || 0, mm || 0);
    if (!Number.isNaN(local.getTime())) return local;
  }
  return null;
};

/** { month: "DEC", day: "27", weekday: "Sat", time: "8:00 PM", relative: "Tomorrow" } */
export const dateParts = (event) => {
  const d = startDate(event);
  if (!d) return null;
  const today = new Date();
  const startOfDay = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diffDays = Math.round((startOfDay(d) - startOfDay(today)) / 86400000);
  const relative = diffDays === 0 ? "Today" : diffDays === 1 ? "Tomorrow" : diffDays > 1 && diffDays < 7 ? d.toLocaleDateString("en-US", { weekday: "long" }) : null;
  return {
    month: d.toLocaleDateString("en-US", { month: "short" }).toUpperCase(),
    day: String(d.getDate()),
    weekday: d.toLocaleDateString("en-US", { weekday: "short" }),
    time: event?.time ? d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }) : null,
    relative,
    full: d.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" }),
  };
};

export const whenLine = (event) => {
  const p = dateParts(event);
  if (!p) return null;
  const day = p.relative || `${p.weekday}, ${p.month.charAt(0)}${p.month.slice(1).toLowerCase()} ${p.day}`;
  return p.time ? `${day} · ${p.time}` : day;
};

export const goingLine = (event) => {
  const going = Number(event?.going) || 0;
  if (event?.spotsLeft === 0) return `${going} going · Full`;
  if (event?.spotsLeft != null && event.spotsLeft <= 5) return `${going} going · ${event.spotsLeft} left`;
  return going ? `${going} going` : "Be the first to join";
};

const idOf = (doc) => String(doc?._id || doc?.id || "");

/** Same card shape as the server's tools, from a raw event (used when the user taps Details). */
export const toEventCard = (raw, userId) => {
  if (!raw) return null;
  const participants = Array.isArray(raw.participants) ? raw.participants : [];
  const going = Number(raw.participantCount) || participants.length;
  const max = Number(raw.maxParticipants) || null;
  const creator = typeof raw.createdBy === "object" ? idOf(raw.createdBy) || raw.createdBy?.userId : raw.createdBy;
  const date = raw.date ? new Date(raw.date).toISOString().slice(0, 10) : null;
  const card = {
    id: idOf(raw),
    title: raw.title || "Event",
    category: raw.category || "other",
    description: raw.description || "",
    date,
    time: raw.time || null,
    location: raw.location || "",
    distanceKm: raw.distanceKm ?? null,
    going,
    maxParticipants: max,
    spotsLeft: max ? Math.max(0, max - going) : null,
    host: raw.creatorName || null,
    isHost: Boolean(userId) && String(creator) === String(userId),
    joined: participants.some((p) => String(p?.userId) === String(userId)),
    bannerUrl: raw.bannerUrl || null,
    status: raw.status === "cancelled" ? "cancelled" : "active",
    comments: Array.isArray(raw.comments) ? raw.comments.length : 0,
    photos: Array.isArray(raw.photos) ? raw.photos.length : 0,
    polls: Array.isArray(raw.polls) ? raw.polls.length : 0,
  };
  const start = startDate(card);
  card.startsAt = start ? start.toISOString() : null;
  card.full = card.spotsLeft === 0;
  card.ended = start ? start.getTime() < Date.now() - 3 * 3600000 : false;
  const slots = Array.isArray(raw.signupSlots) ? raw.signupSlots : [];
  card.openSlots = slots.filter((s) => (s.signups?.length || 0) < (Number(s.maxSignups) || 10)).map((s) => s.title).slice(0, 4);
  const pinned = (Array.isArray(raw.announcements) ? raw.announcements : []).find((a) => a.isPinned) || (raw.announcements || [])[0];
  card.announcement = pinned ? { title: pinned.title || "", body: pinned.body || "" } : null;
  return card;
};

export const loadEventCard = async (eventId, userId) => {
  const res = await getEventByIdAPI(eventId);
  return toEventCard(res?.event || res?.data || res, userId);
};

/** The name the Events screen sends when joining (username, else name, else the email's local part). */
export const eventDisplayName = (user) => {
  const raw = user?.fullname || user?.name || user?.displayName || user?.username || "";
  if (raw && !String(raw).includes("@")) return String(raw).trim();
  const email = String(user?.email || raw || "").trim();
  if (email.includes("@")) return email.split("@")[0].replace(/[._+-]+/g, " ").trim() || "User";
  return "User";
};

const JOIN_REASONS = [
  [/cancel/i, "This event was cancelled."],
  [/ended|past|over/i, "This event has already happened."],
  [/full|limit|capacity/i, "This event is full."],
  [/already/i, "You're already going."],
];

/** RSVPs like the Attend button. Resolves { ok, message }. */
export const attendEvent = async (eventId, user) => {
  try {
    await joinEventAPI(eventId, eventDisplayName(user));
    clearUpcomingCache().catch(() => {});
    return { ok: true };
  } catch (err) {
    const serverMessage = err?.response?.data?.message || err?.message || "";
    const known = JOIN_REASONS.find(([re]) => re.test(serverMessage));
    if (known?.[1] === "You're already going.") return { ok: true, already: true };
    return { ok: false, message: known ? known[1] : serverMessage || "Couldn't RSVP right now. Please try again." };
  }
};

export const sendEventMessage = async (conversationId, body, user) => {
  const res = await sendDmMessageAPI(conversationId, body, eventDisplayName(user));
  return res?.message || null;
};

export const markEventNotificationsRead = (ids = []) => markEventNotificationsReadAPI(ids);

/** Query params for the Events screen's Create form. */
export const createEventParams = (prefill = {}) => {
  const params = { create: "1" };
  for (const key of ["title", "category", "date", "time", "location", "description"]) {
    if (typeof prefill[key] === "string" && prefill[key].trim()) params[key] = prefill[key].trim();
  }
  if (Number.isFinite(Number(prefill.maxParticipants)) && prefill.maxParticipants) params.maxParticipants = String(prefill.maxParticipants);
  return params;
};

export const timeAgo = (value) => {
  if (!value) return "";
  const t = new Date(value).getTime();
  if (Number.isNaN(t)) return "";
  const mins = Math.floor((Date.now() - t) / 60000);
  if (mins < 1) return "now";
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d`;
  return new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
};

export const initialsOf = (name = "") =>
  String(name).trim().split(/\s+/).slice(0, 2).map((w) => w.charAt(0).toUpperCase()).join("") || "?";
