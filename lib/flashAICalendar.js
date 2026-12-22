import * as Linking from "expo-linking";

/**
 * "Add to Google Calendar" without extra permissions or OAuth: Google's event template link opens
 * the Calendar app (or calendar.google.com) with the event filled in, and the user taps Save.
 */
const HOUR_MS = 60 * 60 * 1000;
const MAX_EVENT_MS = 24 * HOUR_MS;

const toGoogleDate = (d) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");

/** Validates an event ({ title, startsAt, endsAt?, location?, details? }); returns null when unusable. */
export const normalizeCalendarEvent = (event = {}) => {
  const start = new Date(event.startsAt);
  if (!event.startsAt || Number.isNaN(start.getTime())) return null;
  let end = event.endsAt ? new Date(event.endsAt) : null;
  if (!end || Number.isNaN(end.getTime()) || end <= start || end - start > MAX_EVENT_MS) end = new Date(start.getTime() + HOUR_MS);
  return {
    title: String(event.title || "PlayFlash event").trim().slice(0, 120),
    startsAt: start.toISOString(),
    endsAt: end.toISOString(),
    location: event.location ? String(event.location).trim().slice(0, 200) : "",
    details: event.details ? String(event.details).trim().slice(0, 500) : "",
  };
};

export const googleCalendarUrl = (event) => {
  const e = normalizeCalendarEvent(event);
  if (!e) return null;
  const query = [
    ["action", "TEMPLATE"],
    ["text", e.title],
    ["dates", `${toGoogleDate(new Date(e.startsAt))}/${toGoogleDate(new Date(e.endsAt))}`],
    ["details", e.details ? `${e.details}\n\nAdded from PlayFlash` : "Added from PlayFlash"],
    ...(e.location ? [["location", e.location]] : []),
  ]
    .map(([k, v]) => `${k}=${encodeURIComponent(v)}`)
    .join("&");
  return `https://calendar.google.com/calendar/render?${query}`;
};

/** Opens Google Calendar with the event; resolves false if nothing could open it. */
export const openInGoogleCalendar = async (event) => {
  const url = googleCalendarUrl(event);
  if (!url) return false;
  try {
    await Linking.openURL(url);
    return true;
  } catch {
    return false;
  }
};
