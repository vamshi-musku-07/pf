import { useState } from "react";
import { Modal, Pressable, Text, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { getAppTheme } from "@/constants/appearanceTheme";
import { LUMA } from "@/components/events/EventsHome";

export const GOOGLE_MAPS_API_KEY = process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY;

/** Normalize API / form date values to YYYY-MM-DD for inputs and pickers. */
const normalizeEventDateToInput = (dateValue) => {
  if (!dateValue) return "";
  const raw = String(dateValue).trim();
  const isoDay = raw.match(/^(\d{4}-\d{2}-\d{2})/);
  if (isoDay) return isoDay[1];
  const d = dateValue instanceof Date ? dateValue : new Date(raw);
  if (Number.isNaN(d.getTime())) return "";
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
};

const parseEventDateInput = (dateValue) => {
  const normalized = normalizeEventDateToInput(dateValue);
  if (!normalized) return null;
  const d = new Date(`${normalized}T12:00:00`);
  return Number.isNaN(d.getTime()) ? null : d;
};

const formatEventDateLabel = (dateValue) => {
  const parsed = parseEventDateInput(dateValue);
  if (!parsed) return "";
  return parsed.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
};

const formatDate = (d) => formatEventDateLabel(d);

const formatDateTime = (date, time) => {
  if (!date) return "";
  const base = formatEventDateLabel(date);
  return time ? `${base}  ${time}` : base;
};

const getEventDateTime = (ev) => {
  if (!ev?.date) return null;
  const d = new Date(ev.date);
  if (Number.isNaN(d.getTime())) return null;
  if (ev.time) {
    const [hh, mm] = String(ev.time).split(":").map(Number);
    d.setHours(Number.isFinite(hh) ? hh : 0, Number.isFinite(mm) ? mm : 0, 0, 0);
  } else {
    d.setHours(23, 59, 59, 999);
  }
  return d;
};

const isEventEnded = (ev) => {
  const dt = getEventDateTime(ev);
  return dt ? dt.getTime() < Date.now() : false;
};

const isEventCancelled = (ev) => String(ev?.status || "").toLowerCase() === "cancelled";

const getParticipantCount = (ev) =>
  Number(ev?.participantCount ?? (Array.isArray(ev?.participants) ? ev.participants.length : 0)) || 0;

const isEventFull = (ev) => {
  const max = Number(ev?.maxParticipants) || 0;
  return max > 0 && getParticipantCount(ev) >= max;
};

const getEventCreatorId = (ev) => {
  const createdBy = ev?.createdBy;
  if (!createdBy) return "";
  if (typeof createdBy === "object") {
    return String(createdBy._id || createdBy.id || createdBy.userId || "");
  }
  return String(createdBy);
};

const isEventOwner = (ev, uid) => {
  if (!uid) return false;
  const creatorId = getEventCreatorId(ev);
  return !!creatorId && String(creatorId) === String(uid);
};

const isUserJoinedEvent = (ev, uid) =>
  isEventOwner(ev, uid) ||
  (!!uid && (ev?.participants || []).some((p) => String(p.userId) === String(uid)));

const isEventPastOrInactive = (ev) => isEventEnded(ev) || isEventCancelled(ev);

const sortEventsForDisplay = (list, { includePast = false } = {}) => {
  const upcoming = [];
  const past = [];
  for (const ev of list) {
    if (isEventPastOrInactive(ev)) past.push(ev);
    else upcoming.push(ev);
  }
  const asc = (a, b) => (getEventDateTime(a)?.getTime() ?? Infinity) - (getEventDateTime(b)?.getTime() ?? Infinity);
  const desc = (a, b) => (getEventDateTime(b)?.getTime() ?? 0) - (getEventDateTime(a)?.getTime() ?? 0);
  upcoming.sort(asc);
  past.sort(desc);
  // Ended/cancelled stay hidden unless a Past view explicitly opts in.
  return includePast ? [...upcoming, ...past] : upcoming;
};

const buildEventSections = (sortedList) => {
  const upcoming = sortedList.filter((ev) => !isEventPastOrInactive(ev));
  const sections = [];
  if (upcoming.length) sections.push({ title: "Explore", data: upcoming });
  return sections;
};

const getErrorMessage = (err, fallback) => {
  const data = err?.response?.data;

  if (typeof data === "string" && data.trim()) return data.trim();
  if (typeof data?.message === "string" && data.message.trim()) return data.message.trim();
  if (typeof data?.error === "string" && data.error.trim()) return data.error.trim();

  if (Array.isArray(data?.errors) && data.errors.length > 0) {
    const joined = data.errors
      .map((item) => {
        if (typeof item === "string") return item;
        if (typeof item?.message === "string") return item.message;
        if (typeof item?.msg === "string") return item.msg;
        return null;
      })
      .filter(Boolean)
      .join(", ");
    if (joined) return joined;
  }

  if (typeof err?.message === "string" && err.message.trim()) return err.message.trim();
  return fallback;
};

/** Payload shape expected by event-service (Joi) */
const buildEventRecurrence = (recurrence) => {
  const type = recurrence?.type;
  if (!type || type === "none") return undefined;
  const out = { type, interval: Number(recurrence.interval) || 1 };
  const end = recurrence.endDate;
  if (end && String(end).trim()) {
    const parsed = new Date(end);
    if (!Number.isNaN(parsed.getTime())) {
      out.endDate = parsed.toISOString();
    }
  }
  return out;
};

const parseJoinBlockReason = (err) => {
  const msg = getErrorMessage(err, "").toLowerCase();
  if (msg.includes("full")) return "full";
  if (msg.includes("cancelled") || msg.includes("canceled")) return "cancelled";
  if (msg.includes("ended") || msg.includes("already taken place") || msg.includes("past")) return "ended";
  return null;
};

const CREATE_FIELD_MESSAGES = {
  title: "Please enter an event title.",
  date: "Please select a date.",
  time: "Please select a time.",
  location: "Please enter a location.",
};

const parseCreateFormApiErrors = (err) => {
  const errors = {};
  const data = err?.response?.data;
  const lines = [];
  if (typeof data === "string" && data.trim()) lines.push(data.trim());
  if (typeof data?.message === "string" && data.message.trim()) lines.push(data.message.trim());
  if (Array.isArray(data?.errors)) {
    data.errors.forEach((item) => {
      if (typeof item === "string") lines.push(item);
      else if (typeof item?.message === "string") lines.push(item.message);
      else if (typeof item?.msg === "string") lines.push(item.msg);
    });
  }
  const blob = lines.join(" ").toLowerCase();
  Object.keys(CREATE_FIELD_MESSAGES).forEach((field) => {
    if (
      blob.includes(field) &&
      (blob.includes("required") || blob.includes("path `") || blob.includes("must"))
    ) {
      errors[field] = CREATE_FIELD_MESSAGES[field];
    }
  });
  return errors;
};

const validateCreateForm = (form, timeDisplay) => {
  const errors = {};
  if (!form.title?.trim()) errors.title = CREATE_FIELD_MESSAGES.title;
  if (!form.date?.trim()) errors.date = CREATE_FIELD_MESSAGES.date;
  if (!form.time?.trim() && !timeDisplay?.trim()) errors.time = CREATE_FIELD_MESSAGES.time;
  if (!form.location?.trim()) errors.location = CREATE_FIELD_MESSAGES.location;
  return errors;
};

export const FieldErrorText = ({ message }) =>
  message ? (
    <Text style={{ color: "#DC2626", fontSize: 12, marginTop: -8, marginBottom: 10, fontWeight: "600" }}>
      {message}
    </Text>
  ) : null;

const CATEGORIES = [
  { label: "Social Event", value: "social event",barcolor:"black", color: "#e4edf18a", bg: "#010c13" },
  { label: "Music & Concerts", value: "music",barcolor:"black", color: "#e4edf18a", bg: "#010c13" },
  { label: "Food & Drink", value: "food",barcolor:"black", color: "#e4edf18a", bg: "#010c13" },
  { label: "Fitness & Wellness", value: "fitness",barcolor:"black", color: "#e4edf18a", bg: "#010c13" },
  { label: "Sports", value: "sports",barcolor:"black", color: "#e4edf18a", bg: "#010c13" },
  { label: "Gaming & Esports", value: "gaming",barcolor:"black", color: "#e4edf18a", bg: "#010c13" },
  { label: "Tech & Hackathon", value: "tech",barcolor:"black", color: "#e4edf18a", bg: "#010c13" },
  { label: "Arts & Culture", value: "arts",barcolor:"black", color: "#e4edf18a", bg: "#010c13" },
  { label: "Networking", value: "networking",barcolor:"black", color: "#e4edf18a", bg: "#010c13" },
  { label: "Outdoor & Adventure", value: "outdoor",barcolor:"black", color: "#e4edf18a", bg: "#010c13" },
  { label: "Workshop", value: "workshop",barcolor:"black", color: "#e4edf18a", bg: "#010c13" },
  { label: "Volunteer Work", value: "volunteer work",barcolor:"black", color: "#e4edf18a", bg: "#010c13" },
  { label: "Fundraiser", value: "fundraiser",barcolor:"black", color: "#e4edf18a", bg: "#010c13" },
  { label: "Other", value: "other",barcolor:"black", color: "#e4edf18a", bg: "#010c13" },
];

const getCatConfig = (val) =>
  CATEGORIES.find((c) => c.value === val) || CATEGORIES[CATEGORIES.length - 1];

const CARD_COLORS = ["#CBD87C", "#E95B4F", "#F9CD62", "#CFCAC2"];

// Strava-style dark theme palette
const T = {
  bg: "#0B0B0F",
  surface: "#17171C",
  surfaceAlt: "#1F1F26",
  border: "#26262D",
  accent: "#9AEA62",
  text: "#FFFFFF",
  textDim: "#9CA3AF",
  textFaint: "#6B7280",
  textMuted: "#6B7280",
  onAccent: "#0B0B0F",
  inputBg: "#1F1F26",
  inputBorder: "#26262D",
  overlay: "rgba(0,0,0,0.6)",
};

const getEventsTheme = (isDark) => {
  const base = getAppTheme(isDark);
  return {
    ...base,
    isDark,
    // Luma-style purple accent to match Events Home UI
    accent: isDark ? LUMA.accent : "#6D28D9",
    onAccent: "#FFFFFF",
    textFaint: base.textMuted,
    controlBg: isDark ? "rgba(255,255,255,0.08)" : "#FFFFFF",
    headerGlow: isDark
      ? ["rgba(124,92,255,0.45)", "rgba(124,92,255,0.18)", "rgba(124,92,255,0)"]
      : ["rgba(124,92,255,0.13)", "rgba(124,92,255,0.05)", "rgba(124,92,255,0)"],
  };
};

const CATEGORY_ICONS = {
  "social event": "people",
  music: "musical-notes",
  food: "restaurant",
  fitness: "barbell",
  sports: "football",
  gaming: "game-controller",
  tech: "hardware-chip",
  arts: "color-palette",
  networking: "briefcase",
  outdoor: "trail-sign",
  workshop: "construct",
  "volunteer work": "heart",
  fundraiser: "cash",
  other: "sparkles",
};

const getCategoryIcon = (val) => CATEGORY_ICONS[val] || "sparkles";

// Short labels for the compact grid-card chip so long names don't overflow.
const CATEGORY_SHORT = {
  "social event": "Social",
  music: "Music",
  food: "Food",
  fitness: "Fitness",
  sports: "Sports",
  gaming: "Gaming",
  tech: "Tech",
  arts: "Arts",
  networking: "Network",
  outdoor: "Outdoor",
  workshop: "Workshop",
  "volunteer work": "Volunteer",
  fundraiser: "Fundraiser",
  other: "Other",
};

const getCategoryShort = (val) => CATEGORY_SHORT[val] || getCatConfig(val).label;

// 3D medallion badges shown on the event grid cards.
const CATEGORY_BADGES = {
  "social event": require("@/assets/images/cat-badge-social.png"),
  music: require("@/assets/images/cat-badge-music.png"),
  food: require("@/assets/images/cat-badge-food.png"),
  fitness: require("@/assets/images/cat-badge-fitness.png"),
  sports: require("@/assets/images/cat-badge-sports.png"),
  gaming: require("@/assets/images/cat-badge-gaming.png"),
  tech: require("@/assets/images/cat-badge-tech.png"),
  arts: require("@/assets/images/cat-badge-arts.png"),
  networking: require("@/assets/images/cat-badge-networking.png"),
  outdoor: require("@/assets/images/cat-badge-outdoor.png"),
  workshop: require("@/assets/images/cat-badge-workshop.png"),
  "volunteer work": require("@/assets/images/cat-badge-volunteer.png"),
  fundraiser: require("@/assets/images/cat-badge-fundraiser.png"),
  other: require("@/assets/images/cat-badge-other.png"),
};

const getCategoryBadge = (val) => CATEGORY_BADGES[val] || CATEGORY_BADGES.other;

// Split a list into rows of two for a 2-column grid.
const chunkPairs = (arr) => {
  const rows = [];
  for (let i = 0; i < arr.length; i += 2) rows.push(arr.slice(i, i + 2));
  return rows;
};

export const CategoryPicker = ({ value, onChange, theme = T }) => {
  const [open, setOpen] = useState(false);
  const selected = getCatConfig(value);

  return (
    <>
      <TouchableOpacity
        onPress={() => setOpen(true)}
        style={{
          backgroundColor: theme.inputBg,
          borderRadius: 12,
          padding: 14,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          marginBottom: 14,
          borderWidth: 1,
          borderColor: theme.inputBorder,
        }}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <View
            style={{
              width: 10,
              height: 10,
              borderRadius: 5,
              backgroundColor: selected.color,
            }}
          />
          <Text style={{ fontSize: 15, color: theme.text, fontWeight: "600" }}>{selected.label}</Text>
        </View>
        <Ionicons name="chevron-down" size={18} color={theme.textDim} />
      </TouchableOpacity>

      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable
          style={{ flex: 1, backgroundColor: theme.overlay, justifyContent: "center", padding: 24 }}
          onPress={() => setOpen(false)}
        >
          <Pressable onPress={(e) => e.stopPropagation()}>
            <View style={{ backgroundColor: theme.surface, borderRadius: 18, overflow: "hidden", borderWidth: 1, borderColor: theme.border }}>
              <View style={{ padding: 16, borderBottomWidth: 1, borderColor: theme.border }}>
                <Text style={{ fontWeight: "800", fontSize: 16, color: theme.text }}>
                  Select Category
                </Text>
              </View>
              {CATEGORIES.map((cat) => (
                <TouchableOpacity
                  key={cat.value}
                  onPress={() => {
                    onChange(cat.value);
                    setOpen(false);
                  }}
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 12,
                    paddingHorizontal: 16,
                    paddingVertical: 14,
                    backgroundColor: value === cat.value ? theme.surfaceAlt : theme.surface,
                    borderBottomWidth: 1,
                    borderColor: theme.border,
                  }}
                >
                  <View
                    style={{
                      width: 12,
                      height: 12,
                      borderRadius: 6,
                      backgroundColor: cat.color,
                    }}
                  />
                  <Text
                    style={{
                      fontSize: 15,
                      color: value === cat.value ? theme.accent : theme.text,
                      fontWeight: value === cat.value ? "800" : "600",
                    }}
                  >
                    {cat.label}
                  </Text>
                  {value === cat.value && (
                    <Ionicons name="checkmark" size={18} color={theme.accent} style={{ marginLeft: "auto" }} />
                  )}
                </TouchableOpacity>
              ))}
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
};


export {
  normalizeEventDateToInput,
  parseEventDateInput,
  formatEventDateLabel,
  formatDate,
  formatDateTime,
  getEventDateTime,
  isEventEnded,
  isEventCancelled,
  getParticipantCount,
  isEventFull,
  getEventCreatorId,
  isEventOwner,
  isUserJoinedEvent,
  isEventPastOrInactive,
  sortEventsForDisplay,
  buildEventSections,
  getErrorMessage,
  buildEventRecurrence,
  parseJoinBlockReason,
  validateCreateForm,
  parseCreateFormApiErrors,
  CREATE_FIELD_MESSAGES,
  getCatConfig,
  getEventsTheme,
  getCategoryIcon,
  getCategoryShort,
  getCategoryBadge,
  chunkPairs,
  CATEGORIES,
};
