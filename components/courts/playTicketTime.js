const PLAY_DEFAULT_TZ = "Asia/Kolkata";
/** Check-in opens this long before slot start (matches partner-service). */
export const PLAY_EARLY_CHECKIN_MS = 30 * 60 * 1000;
/** Check-in remains allowed this long after slot end (matches partner-service). */
export const PLAY_CHECKIN_GRACE_MS = 30 * 60 * 1000;

function playTimeZone(booking) {
  const tz = String(booking?.timezone || "").trim();
  if (!tz) return PLAY_DEFAULT_TZ;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz }).format(new Date(0));
    return tz;
  } catch {
    return PLAY_DEFAULT_TZ;
  }
}

/** Wall-clock offset (zone local minus UTC) at instant, in ms — mirrors partner-service venueTime. */
function zoneOffsetMs(instantMs, timeZone) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(new Date(instantMs));
  const get = (type) => Number(parts.find((part) => part.type === type)?.value || 0);
  const asUtc = Date.UTC(
    get("year"),
    get("month") - 1,
    get("day"),
    get("hour") % 24,
    get("minute"),
    get("second")
  );
  return asUtc - Math.floor(instantMs / 1000) * 1000;
}

/** Positive finite epoch ms only — Number(null)===0 must not count as a real instant. */
function positiveMs(value) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/**
 * UTC ms for `minutes` past local midnight of booking.date in the venue timezone.
 * Prefer backend-provided slotStartMs / slotEndMs when present.
 * Cross-midnight: endMin may be >= 1440 (startMin + duration).
 */
export function playMoment(booking, minutes, { field } = {}) {
  if (field === "start") {
    const ms = positiveMs(booking?.slotStartMs);
    if (ms != null) return ms;
  }
  if (field === "end") {
    const ms = positiveMs(booking?.slotEndMs);
    if (ms != null) return ms;
  }
  const [year, month, day] = String(booking?.date || "").split("-").map(Number);
  if (!year || !month || !day) return 0;
  const mins = Number(minutes);
  if (!Number.isFinite(mins) || mins < 0) return 0;
  const timeZone = playTimeZone(booking);
  const wall = Date.UTC(year, month - 1, day) + mins * 60 * 1000;
  const first = wall - zoneOffsetMs(wall, timeZone);
  return wall - zoneOffsetMs(first, timeZone);
}

export function playCheckInWindow(booking) {
  const opensRaw = positiveMs(booking?.checkInOpensAtMs);
  const closesRaw = positiveMs(booking?.checkInClosesAtMs);
  const start = playMoment(booking, booking?.startMin, { field: "start" });
  const end = playMoment(booking, booking?.endMin, { field: "end" });

  if (opensRaw != null && closesRaw != null) {
    return { opensAt: opensRaw, closesAt: closesRaw, start, end };
  }
  if (!start || !end) return { opensAt: 0, closesAt: 0, start: 0, end: 0 };
  return {
    start,
    end,
    opensAt: start - PLAY_EARLY_CHECKIN_MS,
    closesAt: end + PLAY_CHECKIN_GRACE_MS,
  };
}

/** too_early | valid | ended — same contract as backend evaluateCheckInTime. */
export function playCheckInTime(booking, now = Date.now()) {
  const { opensAt, closesAt } = playCheckInWindow(booking);
  if (!Number.isFinite(opensAt) || !Number.isFinite(closesAt) || !opensAt || !closesAt) return "ended";
  if (now < opensAt) return "too_early";
  if (now > closesAt) return "ended";
  return "valid";
}

/** upcoming | active | completed — based on venue-TZ slot bounds. */
export function playSlotPhase(booking, now = Date.now()) {
  const start = playMoment(booking, booking?.startMin, { field: "start" });
  const end = playMoment(booking, booking?.endMin, { field: "end" });
  if (!start || !end) return "upcoming";
  if (now < start) return "upcoming";
  if (now < end) return "active";
  return "completed";
}

export function playShowOver(booking, now = Date.now()) {
  return playSlotPhase(booking, now) === "completed";
}

/**
 * QR dimming: cancelled/refunded, or past check-in close (now > closesAt).
 * Not expired merely because check-in has not opened.
 */
export function playQrExpired(booking, now = Date.now()) {
  if (["cancelled", "expired", "failed"].includes(booking?.status)) return true;
  if (Number(booking?.cancelRefundPaise) > 0) return true;
  return playCheckInTime(booking, now) === "ended";
}

export function playEnded(booking, now = Date.now()) {
  return ["cancelled", "expired", "failed"].includes(booking?.status) || playShowOver(booking, now);
}

/** Customer-facing captured amount (rupees). Never fall back to court price when paid differs. */
export function playTicketPaidRupees(booking) {
  if (booking?.customerPaidPaise != null && Number.isFinite(Number(booking.customerPaidPaise))) {
    return Number(booking.customerPaidPaise) / 100;
  }
  if (booking?.amountPaise != null && Number.isFinite(Number(booking.amountPaise))) {
    return Number(booking.amountPaise) / 100;
  }
  return Number(booking?.amount) || 0;
}

export function playTicketCourtRupees(booking) {
  if (booking?.courtAmountPaise != null && Number.isFinite(Number(booking.courtAmountPaise))) {
    return Number(booking.courtAmountPaise) / 100;
  }
  return Number(booking?.amount) || 0;
}
